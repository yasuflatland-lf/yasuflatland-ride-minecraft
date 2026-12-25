import * as fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string, cases: unknown) =>
  python.run(
    `import json, os, sys
from itertools import combinations
from unittest.mock import patch
sys.path.insert(0, 'tools')
from tool_loader import load_tool
m = load_tool('atlas_pack')
os.environ['YASU_ATLAS_PACK_CACHE'] = '0'
cases = json.loads(input())

def assert_default_plan(plan, count):
    assert len(plan) == 10
    for (order, first), (other, second) in zip(plan[::2], plan[1::2]):
        assert (first, second) == (m.ScoreMode.BEST_SHORT_SIDE, m.ScoreMode.BOTTOM_LEFT)
        assert order == other and sorted(order) == list(range(count))

${script}`,
    JSON.stringify(cases),
  );

const side = fc.constantFrom(2, 4, 8);
const smallRect = fc.tuple(side, side);

it("packs requests above 512 regions repeatably within 10% of the default plan's area", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(smallRect, { minLength: 513, maxLength: 540 }),
      async (sizes) => {
        await run(
          `sizes = tuple(m.Size(*size) for size in cases)
request = m.PackRequest(sizes, 0, 256)
result = m.search(request)
assert result == m.search(request)
width, height = result.size
assert 0 < width <= request.max_side and 0 < height <= request.max_side
assert len(result.origins) == len(sizes)
bounds = m.Rect(0, 0, width, height)
placed = [m.Rect(*origin, *size) for origin, size in zip(result.origins, sizes)]
assert all(bounds.contains(rect) for rect in placed)
assert not any(a.overlaps(b) for a, b in combinations(placed, 2))
with patch.object(m, 'SINGLE_PLAN_ABOVE_REGIONS', len(sizes)):
    ref_width, ref_height = m.search(request).size
assert width * height * 10 <= ref_width * ref_height * 11`,
          sizes,
        );
      },
    ),
    // One run packs 513 to 540 regions in about 0.16 s. 10 runs take about 1.6 s.
    { numRuns: 10 },
  );
});

it.each([512, 513])(
  "selects the expected plan for %i regions",
  async (count) => {
    await run(
      `sizes = tuple(m.Size(2, 2 + i % 2) for i in range(cases))
request = m.PackRequest(sizes, 0, 256)
with patch.object(m, '_best_over_widths', wraps=m._best_over_widths) as search:
    m.search(request)
    search.assert_called_once()
    actual_request, plan = search.call_args.args
    assert actual_request == request
    if cases == 512:
        assert_default_plan(plan, cases)
    else:
        tallest_first = [*range(1, cases, 2), *range(0, cases, 2)]
        assert plan == [(tallest_first, m.ScoreMode.BOTTOM_LEFT)]`,
      count,
    );
  },
);

it("falls back to the default plan when the single plan finds no layout", async () => {
  await run(
    `sizes = (m.Size(2, 2),) * 513
request = m.PackRequest(sizes, 0, 256)
with patch.object(m, 'SINGLE_PLAN_ABOVE_REGIONS', len(sizes)):
    expected = m.search(request)
with patch.object(m, 'single_plan', return_value=[]), patch.object(m, '_best_over_widths', wraps=m._best_over_widths) as search:
    assert m.search(request) == expected
    first, fallback = search.call_args_list
    assert first.args == (request, [])
    assert fallback.args[0] == request
    assert_default_plan(fallback.args[1], len(sizes))`,
    null,
  );
});

it("fits 513 regions within 48 pixels only after falling back", async () => {
  await run(
    `sizes = ((44, 10), (18, 8), (24, 17), (14, 22), (40, 10)) + ((1, 1),) * 508
request = m.PackRequest(sizes, 0, 48)
assert m._best_over_widths(request, m.single_plan(sizes)) is None
assert m.search(request).size == (48, 46)`,
    null,
  );
});

it("uses the same stable height order as the default search with bottom-left scoring", async () => {
  const cases = await fc.sample(
    fc.array(smallRect, { minLength: 4, maxLength: 40 }),
    { numRuns: 20 },
  );
  const results = JSON.parse(
    await run(
      `results = []
for index, case in enumerate(cases):
    sizes = tuple(m.Size(*size) for size in case)
    assert m.single_plan(sizes) == [(m.search_orders(sizes)[2], m.ScoreMode.BOTTOM_LEFT)], (index, case)
    results.append(True)
print(json.dumps(results))`,
      cases,
    ),
  );
  expect(results).toHaveLength(cases.length);
  results.forEach((result: unknown, index: number) => {
    expect(result, `case ${index}: ${JSON.stringify(cases[index])}`).toBe(true);
  });
});

it("includes the single-plan threshold in the cache key", async () => {
  await run(
    `request = m.PackRequest((m.Size(2, 2),), 0, 256)
key = m.cache_key(request)
with patch.object(m, 'SINGLE_PLAN_ABOVE_REGIONS', 513):
    assert m.cache_key(request) != key`,
    null,
  );
});
