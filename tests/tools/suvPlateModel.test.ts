import { afterAll, beforeAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const PILOT_SHA256 =
  "d18481b468c6a2efa427efefdf8a8b0c9bbd1b7ce02426cfbb429593140c9aa8";
const TOLERANCE_PX = 0.01;
const VISIBLE_TYRE_X = -18.6;

const worker = startPythonWorker();
afterAll(() => worker.close());

type Vector = [number, number, number];
type Pilot = {
  sha256: string;
  tagHash: string;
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
from suv_plate_model import AREAS, build_car, SuvKit
from suv_plate_palette import KHAKI, PAINT_SHADES

cubes, tags = build_car()
text = json.dumps(plate_kit.to_json(cubes), sort_keys=True, separators=(",", ":"))
wheel = [c for c, t in zip(cubes, tags) if t.area == "wheels"]
corners = [
    tuple(c.center[i] + sum(s * size * axis[i] / 2 for s, size, axis in zip(signs, c.size, c.basis))
          for i in range(3))
    for c in wheel for signs in itertools.product((-1, 1), repeat=3)
]
print(json.dumps({
    "sha256": hashlib.sha256(text.encode()).hexdigest(),
    "allocation": {name:m.ALLOCATION for name,m in AREAS.items()},
    "tagHash": hashlib.sha256(json.dumps([{"area": t.area, "pass": t.pass_, "region": t.region, "density": t.density}
                                         for t in tags], sort_keys=True).encode()).hexdigest(),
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

it("sets the seven area budgets in build order", () => {
  expect(Object.keys(pilot.allocation)).toEqual([
    "wheels",
    "body",
    "front",
    "doors",
    "interior",
    "forms",
    "lamps",
  ]);
  expect(Object.values(pilot.allocation)).toEqual([
    400, 420, 180, 120, 250, 150, 40,
  ]);
});

it("mirrors a tilted plate without changing its art or region", async () => {
  await worker.run(`
from suv_plate_model import SuvKit
from plate_kit import mirror_x, mul
from plate_passes import Pass
kit = SuvKit().area("body").assembly("body_test").pass_(Pass.FIXED).region("side", 3)
for view in (kit, kit.mirrored()):
    view.flat([(2,0,0),(3,1,0),(3,1,4),(2,0,4)], lambda *args: (123,45,67))
left, right = kit.cubes
x,y,z = map(mirror_x, left.basis)
assert right == left._replace(center=mirror_x(left.center), basis=(x,y,mul(z,-1)))
assert kit.tags[0] == kit.tags[1] == ("body","body_test",Pass.FIXED,"side",3)
`);
});

it("tags every cube like the prototype", () => {
  expect(pilot.tagHash).toBe(
    "f884fe33a2c520624aaf5a027d3a6b924c15014ceb05e6e19c279b9445ecc088",
  );
  expect(pilot.tagCount).toBe(pilot.cubeCount);
  expect(pilot.cubeCount).toBe(166);
  expect(pilot.passes).toEqual({ fixed: 123, paint: 39, lit: 3, glass: 1 });
  expect(pilot.areas).toEqual({
    wheels: 88,
    doors: 19,
    body: 55,
    lamps: 4,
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
