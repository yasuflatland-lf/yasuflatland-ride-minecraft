import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

it.each([
  ["windshield", 84, [-20.15, 21.87, -16.62], [20.15, 31.96, 24.16]],
  ["tower", 28, [-21, 24.37, -27.14], [21, 42.51, 3.09]],
  ["canopy", 68, [-18.04, 35.34, -30.49], [17.99, 51.2, 13.85]],
])("bounds the %s geometry", async (group, count, min, max) => {
  const result: { count: number; min: number[]; max: number[] } = JSON.parse(
    await worker.run(`import json, sys, itertools
sys.path.insert(0, "tools")
from plate_kit import Kit
from sportsboat_top import build
k = Kit()
build(k)
cubes = [c for c in k.cubes if c.group == ${JSON.stringify(group)}]
corners = [[c.center[i] + sum(sign[j] * 0.5 * c.size[j] * c.basis[j][i] for j in range(3)) for i in range(3)] for c in cubes for sign in itertools.product((-1, 1), repeat=3)]
print(json.dumps({"count": len(cubes), "min": [min((p[i] for p in corners), default=0) for i in range(3)], "max": [max((p[i] for p in corners), default=0) for i in range(3)]}))`),
  );
  expect(result.count).toBe(count);
  for (let i = 0; i < 3; i++) {
    expect(
      Math.abs((result.min[i] ?? NaN) - (min[i] ?? NaN)),
    ).toBeLessThanOrEqual(0.05);
    expect(
      Math.abs((result.max[i] ?? NaN) - (max[i] ?? NaN)),
    ).toBeLessThanOrEqual(0.05);
  }
});

it("keeps the windshield glass translucent", async () => {
  const result: {
    windshield: number;
    colors: number[][];
    tower: number;
    canopy: number;
  } = JSON.parse(
    await worker.run(`import json, sys
sys.path.insert(0, "tools")
from plate_kit import Kit
from sportsboat_top import build
k = Kit()
build(k)
translucent = lambda c: c.tex is not None and any(0 < a < 255 for a in c.tex.rgba[3::4])
glass = [c for c in k.cubes if c.group == "windshield" and translucent(c)]
colors = sorted({tuple(c.tex.rgba[i:i+4]) for c in glass for i in range(0, len(c.tex.rgba), 4) if c.tex.rgba[i+3]})
print(json.dumps({"windshield": len(glass), "colors": colors, "tower": sum(translucent(c) for c in k.cubes if c.group == "tower"), "canopy": sum(translucent(c) for c in k.cubes if c.group == "canopy")}))`),
  );
  expect(result.windshield).toBe(24);
  expect(result.colors).toEqual([[170, 205, 220, 70]]);
  expect(result.tower).toBe(0);
  expect(result.canopy).toBe(0);
});
