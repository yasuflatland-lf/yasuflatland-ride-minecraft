import { afterAll, beforeAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const PILOT_SHA256 =
  "561c4cc6ef70f4ce1e93506e1cce78a9fbe50a7ed0b621a817cb305931235cf3";
const TOLERANCE_PX = 0.01;
const VISIBLE_TYRE_X = -18.6;

const worker = startPythonWorker();
afterAll(() => worker.close());

type Vector = [number, number, number];
type Pilot = {
  sha256: string;
  allocation: Record<string, number>;
  areas: Record<string, number>;
  passes: Record<string, number>;
  tagCount: number;
  cubeCount: number;
  wheelCentre: Vector;
  wheelMin: Vector;
  wheelMax: Vector;
  paintShades: [number, number, number][];
  khaki: number[];
};

let pilot: Pilot;

beforeAll(async () => {
  pilot = JSON.parse(
    await worker.run(`
import hashlib, itertools, json, sys
from collections import Counter
sys.path.insert(0, "tools")
import plate_kit
from suv_plate_dims import WHEEL_FL_CENTRE
from suv_plate_model import ALLOCATION, build_pilot
from suv_plate_palette import KHAKI, PAINT_SHADES

cubes, tags = build_pilot()
text = json.dumps(plate_kit.to_json(cubes), sort_keys=True, separators=(",", ":"))
wheel = [c for c, t in zip(cubes, tags) if t.area == "wheel_fl"]
corners = [
    tuple(c.center[i] + sum(s * size * axis[i] / 2 for s, size, axis in zip(signs, c.size, c.basis))
          for i in range(3))
    for c in wheel for signs in itertools.product((-1, 1), repeat=3)
]
print(json.dumps({
    "sha256": hashlib.sha256(text.encode()).hexdigest(),
    "allocation": ALLOCATION,
    "areas": Counter(t.area for t in tags),
    "passes": Counter(t.pass_ for t in tags),
    "tagCount": len(tags),
    "cubeCount": len(cubes),
    "wheelCentre": WHEEL_FL_CENTRE,
    "wheelMin": [min(p[i] for p in corners) for i in range(3)],
    "wheelMax": [max(p[i] for p in corners) for i in range(3)],
    "paintShades": PAINT_SHADES,
    "khaki": KHAKI,
}))
`),
  );
});

it("matches the ported pilot", () => {
  expect(pilot.sha256).toBe(PILOT_SHA256);
});

it("keeps every pilot area within ten percent of its allocation", () => {
  expect(Object.keys(pilot.areas).sort()).toEqual(
    Object.keys(pilot.allocation).sort(),
  );
  for (const [area, count] of Object.entries(pilot.areas)) {
    expect(count, area).toBeLessThanOrEqual(
      (pilot.allocation[area] ?? 0) * 1.1,
    );
  }
});

it("tags every cube like the prototype", () => {
  expect(pilot.tagCount).toBe(pilot.cubeCount);
  expect(pilot.cubeCount).toBe(164);
  expect(pilot.passes).toEqual({ fixed: 123, paint: 37, lit: 3, glass: 1 });
  expect(pilot.areas).toEqual({
    wheel_fl: 88,
    door_fl: 19,
    fender_fl: 53,
    headlight_l: 4,
  });
});

it("pivots wheel_fl at the frozen wheel centre", () => {
  const [, centreY, centreZ] = pilot.wheelCentre;
  const [minX, minY, minZ] = pilot.wheelMin;
  const [maxX, maxY, maxZ] = pilot.wheelMax;
  expect(Math.abs((minY + maxY) / 2 - centreY)).toBeLessThan(TOLERANCE_PX);
  expect(Math.abs((minZ + maxZ) / 2 - centreZ)).toBeLessThan(TOLERANCE_PX);
  // The visible tyre plane sits 1.7 px outboard of the bone pivot; the wheel turns about x, so only y and z must match.
  expect(Math.abs((minX + maxX) / 2 - VISIBLE_TYRE_X)).toBeLessThan(
    TOLERANCE_PX,
  );
});

it("exposes the paint greys and khaki for the export", () => {
  expect(pilot.paintShades.map(([grey]) => grey)).toEqual([
    240, 226, 212, 196, 178, 160, 140,
  ]);
  expect(pilot.khaki).toEqual([142, 128, 88]);
});
