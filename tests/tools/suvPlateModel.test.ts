import { afterAll, beforeAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const FROZEN_V3_SHA256 =
  "f8904a4bf2fc2c6890b7062031f68dfe79d7c6582ca7972f7941e1ce023b2068";
const TOLERANCE_PX = 0.01;
const VISIBLE_TYRE_X = -18.6;

const worker = startPythonWorker();
afterAll(() => worker.close());

type Vector = [number, number, number];
type Skeleton = {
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

let skeleton: Skeleton;

beforeAll(async () => {
  skeleton = JSON.parse(
    await worker.run(`
import hashlib, itertools, json, sys
from collections import Counter
sys.path.insert(0, "tools")
import plate_kit
from suv_fixtures import painted_car
from suv_plate_dims import WHEEL_FL_CENTRE
from suv_plate_model import AREAS
from suv_plate_palette import KHAKI, PAINT_SHADES

cubes, tags = painted_car()
# Keep the unchanged v3 wheel and fender pinned independently of later area additions.
pilot = [(c,t) for c,t in zip(cubes,tags) if t.area == 'wheels' or
         (t.assembly == 'body_front_fender' and c.center[0] < 0)]
cubes, tags = zip(*pilot)
text = json.dumps(plate_kit.to_json(cubes), sort_keys=True, separators=(",", ":"))
wheel = [c for c, t in zip(cubes, tags) if c.group == "wheel_fl"]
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

it("preserves the frozen v3 wheel and fender", () => {
  expect(skeleton.sha256).toBe(FROZEN_V3_SHA256);
});

it("preserves SUV geometry, texture dimensions and tags without painting", async () => {
  await worker.run(`
import sys
sys.path.insert(0, "tools")
from suv_fixtures import painted_car
from suv_plate_model import build_car

painted, tags = painted_car()
blank, blank_tags = build_car(textures=False)
assert tuple(blank_tags) == tags
for cube, expected in zip(blank, painted, strict=True):
    if expected.tex is not None:
        tex = expected.tex
        expected = expected._replace(tex=tex._replace(rgba=bytes(tex.w * tex.h * 4)))
    assert cube == expected
`);
});

it("sets the seven area budgets in build order", () => {
  expect(Object.keys(skeleton.allocation)).toEqual([
    "wheels",
    "body",
    "front",
    "doors",
    "interior",
    "forms",
    "lamps",
  ]);
  expect(Object.values(skeleton.allocation)).toEqual([
    405, 420, 180, 120, 250, 150, 40,
  ]);
});

it("mirrors a tilted plate without changing its art or region", async () => {
  await worker.run(`
import sys
sys.path.insert(0, "tools")
from suv_plate_model import SuvKit
import suv_plate_export as export
from plate_kit import mirror_x, mul
from plate_passes import Pass
kit = SuvKit().area("body").assembly("body_front_fender").pass_(Pass.FIXED).region("side", 3)
for view in (kit, kit.mirrored()):
    view.flat([(2,0,0),(3,1,0),(3,1,4),(2,0,4)], lambda p: (int(p[0]*30),45,67))
left, right = kit.cubes
x,y,z = map(mirror_x, left.basis)
assert right == left._replace(center=mirror_x(left.center), basis=(x,y,mul(z,-1)))
fixed = export.build(kit.cubes, kit.tags, "geometry.test").fixed
body = next(b for b in fixed.geometry["minecraft:geometry"][0]["bones"] if b["name"] == "body")
assert body["cubes"][0]["uv"] == body["cubes"][1]["uv"]
assert kit.tags[0] == kit.tags[1] == ("body","body_front_fender",Pass.FIXED,"side",3)
`);
});

it("tags every cube like the prototype", () => {
  expect(skeleton.tagHash).toBe(
    "573747d0be9cf1e3ad9bd5a566e2c856b8df3c81f451e15338ef8e098c695c99",
  );
  expect(skeleton.tagCount).toBe(skeleton.cubeCount);
  expect(skeleton.cubeCount).toBe(460);
  expect(skeleton.passes).toEqual({ fixed: 429, paint: 31 });
  expect(skeleton.areas).toEqual({
    wheels: 405,
    body: 55,
  });
});

it("pivots wheel_fl at the frozen wheel centre", () => {
  const [, centreY, centreZ] = skeleton.wheelCentre;
  const [minX, minY, minZ] = skeleton.wheelMin;
  const [maxX, maxY, maxZ] = skeleton.wheelMax;
  expect(Math.abs((minY + maxY) / 2 - centreY)).toBeLessThan(TOLERANCE_PX);
  expect(Math.abs((minZ + maxZ) / 2 - centreZ)).toBeLessThan(TOLERANCE_PX);
  // The visible tyre plane sits 1.7 px outboard of the bone pivot; the wheel turns about x, so only y and z must match.
  expect(Math.abs((minX + maxX) / 2 - VISIBLE_TYRE_X)).toBeLessThan(
    TOLERANCE_PX,
  );
});

it("exposes the paint greys and khaki for the export", () => {
  expect(skeleton.paintShades.map(([grey]) => grey)).toEqual([
    240, 226, 212, 196, 178, 160, 140,
  ]);
  expect(skeleton.khaki).toEqual([142, 128, 88]);
});

it("measures the shipped pack and all seven areas for vehicle comparison", async () => {
  await worker.run(`
import sys
from pathlib import Path
sys.path.insert(0, "tools")
from vehicle_compare import TARGETS, _measure, counts_table
from suv_plate_model import AREA_ORDER
counts = _measure(Path.cwd(), TARGETS["suv"])
assert tuple(counts.areas) == AREA_ORDER
assert sum(area.cubes for area in counts.areas.values()) == 1436
assert len(counts.passes) == 4 and counts.texture_bytes == 2658976
table = counts_table(TARGETS["suv"], counts, counts)
assert "| Shipped cubes | 1460 | 1460 | 0 |" in table
assert "| UV-bound faces | 3333 | 3333 | 0 |" in table
`);
});
