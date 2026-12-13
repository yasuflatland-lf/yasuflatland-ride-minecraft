import fc from "fast-check";
import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const side = fc.integer({ min: 1, max: 12 });
const widthCase = fc.record({
  sizes: fc.array(fc.tuple(side, side), { maxLength: 9 }),
  gutter: fc.integer({ min: 0, max: 2 }),
  width: fc.integer({ min: 6, max: 32 }),
  limit: fc.integer({ min: 6, max: 48 }),
});

it("matches the first successful attempt at each height and the best layout across probes", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(widthCase, { minLength: 6, maxLength: 6 }),
      async (cases) => {
        await python.run(
          `import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
m = load_tool('atlas_pack_width')

def reference(sizes, gutter, width, limit, plan):
    area = sum(s.w * s.h for s in sizes)
    start = max(max(s.h for s in sizes), (area + width - 1) // width)
    end = sum(s.h for s in sizes)
    heights = range(start, 1 + (end if limit is None else min(limit, end)))
    layouts = []
    while heights:
        mid = (len(heights) - 1) // 2
        attempts = [m.attempt(sizes, width, heights[mid], order, mode) for order, mode in plan]
        fits = [result for result in attempts if result is not None]
        if not fits:
            heights = heights[mid + 1:]
            continue
        placed = [fits[0][i] for i in range(len(sizes))]
        w = max(r.x + r.w - gutter for r in placed)
        h = max(r.y + r.h - gutter for r in placed)
        layouts.append((w * h, w, h, tuple((r.x, r.y) for r in placed)))
        heights = heights[:mid]
    return min(layouts, default=None)

for case in json.loads(input()):
    gutter = case['gutter']
    sizes = [m.free_space.Size(w + gutter, h + gutter)
             for w, h in [(2, 6), (6, 2), (2, 6), *case['sizes']]]
    width = case['width'] + gutter
    order = range(len(sizes))
    orders = (order, order[::-1])
    both = [(indices, mode) for indices in orders for mode in m.ScoreMode]
    bottom = [(indices, m.ScoreMode.BOTTOM_LEFT) for indices in orders]
    for plan in (both, bottom, []):
        for limit in (None, case['limit'], max(s.h for s in sizes) - 1):
            expected = reference(sizes, gutter, width, limit, plan)
            actual = m.search_width(sizes, gutter, width, limit, plan)
            assert actual == expected, (case, plan, limit, actual, expected)
print('ok')`,
          JSON.stringify(cases),
        );
      },
    ),
    { numRuns: 10 },
  );
});
