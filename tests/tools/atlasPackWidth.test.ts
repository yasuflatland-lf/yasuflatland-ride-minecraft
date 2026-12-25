import * as fc from "fast-check";
import { afterAll, expect, it } from "vitest";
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

const referenceSource = `import json, sys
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
    return min(layouts, default=None)`;

it("matches the first successful attempt at each height and the best layout across probes", async () => {
  const cases = await fc.sample(widthCase, { numRuns: 60 });
  const results = JSON.parse(
    await python.run(
      `${referenceSource}
results = []
for index, case in enumerate(json.loads(input())):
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
            assert actual == expected, (index, case, plan, limit, actual, expected)
    results.append(True)
print(json.dumps(results))`,
      JSON.stringify(cases),
    ),
  );
  expect(results).toHaveLength(cases.length);
  results.forEach((result: unknown, index: number) => {
    expect(result, `case ${index}: ${JSON.stringify(cases[index])}`).toBe(true);
  });
});

it("matches per-probe bottom-left layouts with zero extents", async () => {
  await python.run(`${referenceSource}

for regions, width, limit, first, second in (
    ([(0, 0), (0, 1), (1, 1)], 1, 2, (2, 0, 1), (1, 2, 0)),
    ([(1, 1), (1, 1), (1, 1), (1, 0)], 3, 3, (0, 1, 2, 3), (0, 1, 2, 3)),
):
    sizes = [m.free_space.Size(w, h) for w, h in regions]
    plan = [(first, m.ScoreMode.BEST_SHORT_SIDE), (second, m.ScoreMode.BOTTOM_LEFT)]
    expected = reference(sizes, 0, width, limit, plan)
    actual = m.search_width(sizes, 0, width, limit, plan)
    assert actual == expected, (regions, actual, expected)`);
});

it("reuses bottom-left attempts at the initial height bound", async () => {
  await python.run(`import sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
m = load_tool('atlas_pack_width')

sizes = [m.free_space.Size(1, 2), m.free_space.Size(3, 1), m.free_space.Size(2, 4)]
width = 3
bottom_left = m.ScoreMode.BOTTOM_LEFT
short_side = m.ScoreMode.BEST_SHORT_SIDE
attempt = m.attempt
calls = []

def record(sizes, width, height, order, mode):
    calls.append((order, mode, height))
    return attempt(sizes, width, height, order, mode)

def reference_calls(plan):
    calls.clear()
    high = upper_bound
    low = max(max(s.h for s in sizes), (sum(s.w * s.h for s in sizes) + width - 1) // width)
    while low <= high:
        height = (low + high) // 2
        if any(m.attempt(sizes, width, height, order, mode) is not None for order, mode in plan):
            high = height - 1
        else:
            low = height + 1
    return calls.copy()

order = (2, 0, 1)
upper_bound = sum(s.h for s in sizes)
# The first probe reaches two bottom-left entries and stops before the third.
plan = [(order, short_side), ((0, 1, 2), bottom_left), ((0, 2, 1), bottom_left), ((1, 0, 2), bottom_left)]
m.attempt = record
try:
    for limit, high in ((None, upper_bound), (upper_bound - 1, upper_bound - 1)):
        calls.clear()
        m.search_width(sizes, 0, width, limit, [(order, bottom_left)])
        expected = [(order, bottom_left, high)]
        assert calls == expected, (limit, calls, expected)

    calls.clear()
    m.search_width(sizes, 0, width, 6, [((0, 1, 2), bottom_left)])
    assert calls == [((0, 1, 2), bottom_left, 6)], calls

    reference = reference_calls(plan)
    calls.clear()
    m.search_width(sizes, 0, width, None, plan)
    expected_short = [call for call in reference if call[1] == short_side]
    actual_short = [call for call in calls if call[1] == short_side]
    assert expected_short and actual_short == expected_short, (actual_short, expected_short)
    expected_bottom = list(dict.fromkeys(
        (indices, mode, upper_bound) for indices, mode, _ in reference if mode == bottom_left
    ))
    actual_bottom = [call for call in calls if call[1] == bottom_left]
    assert actual_bottom == expected_bottom, (actual_bottom, expected_bottom)
finally:
    m.attempt = attempt`);
});
