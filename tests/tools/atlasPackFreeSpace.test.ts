import fc from "fast-check";
import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string, cases: unknown) =>
  python.run(
    `import json, sys
from itertools import combinations, product
sys.path.insert(0, 'tools')
from tool_loader import load_tool
m = load_tool('atlas_pack')
cases = json.loads(input())

def cells(x, y, w, h):
    return set(product(range(x, x + w), range(y, y + h)))

def maximal_rects(width, height, free):
    for x, right in combinations(range(width + 1), 2):
        for y, bottom in combinations(range(height + 1), 2):
            w, h = right - x, bottom - y
            if not cells(x, y, w, h) <= free:
                continue
            if cells(x - 1, y, 1, h) <= free or cells(right, y, 1, h) <= free:
                continue
            if cells(x, y - 1, w, 1) <= free or cells(x, bottom, w, 1) <= free:
                continue
            yield m.Rect(x, y, w, h)

def choice(rects, size, mode):
    w, h = size
    def key(rect):
        x, y, fw, fh = rect
        if mode == m.ScoreMode.BOTTOM_LEFT:
            score = (y + h, x, fw * fh - w * h)
        else:
            short, long = sorted((fw - w, fh - h))
            score = (short, long, y, x)
        return score, x, y

    fits = (r for r in rects if r.w >= w and r.h >= h)
    best = min(fits, key=key, default=None)
    return None if best is None else m.Rect(best.x, best.y, w, h)

def check(space, width, height, free, probe):
    expected = sorted(maximal_rects(width, height, free))
    actual = space.rects()
    assert all(type(r) is m.Rect for r in actual)
    assert len(actual) == len(set(actual))
    assert actual == expected, (actual, expected)
    for mode in m.ScoreMode:
        for size in (m.Size(1, 1), probe, m.Size(width + 1, 1)):
            fit = space.best_fit(size, mode)
            wanted = choice(expected, size, mode)
            assert fit == wanted, (size, mode, fit, wanted)
    return expected

${script}`,
    JSON.stringify(cases),
  );

const side = fc.integer({ min: 1, max: 10 });
const coordinate = fc.integer({ min: -3, max: 11 });
const placement = fc.tuple(coordinate, coordinate, side, side);
const small = fc.integer({ min: 1, max: 4 });
const size = fc.tuple(small, small);
const batch = <T>(step: fc.Arbitrary<T>) =>
  fc.array(
    fc.tuple(side, side, fc.array(step, { minLength: 3, maxLength: 9 })),
    { minLength: 6, maxLength: 6 },
  );

it("matches maximal free rectangles and fits after overlapping or clipped placements", async () => {
  await fc.assert(
    fc.asyncProperty(batch(placement), async (cases) => {
      await run(
        `for width, height, placements in cases:
    space = m.FreeSpace(width, height)
    free = cells(0, 0, width, height)
    for x, y, w, h in placements:
        space.place(m.Rect(x, y, w, h))
        free -= cells(x, y, w, h)
        check(space, width, height, free, m.Size(w, h))`,
        cases,
      );
    }),
    {
      numRuns: 8,
      examples: [
        [
          [
            [
              10,
              10,
              [
                [2, 2, 4, 4],
                [-1, 3, 5, 2],
                [11, 0, 1, 1],
                [5, 5, 6, 6],
              ],
            ],
            // Random runs can miss a surviving neighbor that contains the new left or top piece.
            [
              4,
              4,
              [
                [1, 0, 1, 1],
                [1, 0, 1, 2],
              ],
            ],
            [
              4,
              4,
              [
                [0, 1, 1, 1],
                [0, 1, 2, 1],
              ],
            ],
          ],
        ],
      ],
    },
  );
});

it("matches the cell oracle throughout best-fit sequences in both modes", async () => {
  await fc.assert(
    fc.asyncProperty(batch(size), async (cases) => {
      await run(
        `for width, height, sizes in cases:
    for mode in m.ScoreMode:
        space = m.FreeSpace(width, height)
        free = cells(0, 0, width, height)
        expected = [m.Rect(0, 0, width, height)]
        for pair in sizes:
            size = m.Size(*pair)
            fit = space.best_fit(size, mode)
            assert fit == choice(expected, size, mode)
            if fit is not None:
                covered = cells(*fit)
                assert covered <= free, fit
                space.place(fit)
                free -= covered
            expected = check(space, width, height, free, size)`,
        cases,
      );
    }),
    { numRuns: 8 },
  );
});
