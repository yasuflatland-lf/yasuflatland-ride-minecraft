import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string) =>
  python.run(`import json
import math
import sys
from pathlib import Path
sys.path.insert(0, "tools")
from tool_loader import load_tool
def source_bones():
    geo = json.loads(Path(".cache/generated/scooter_source.geo.json").read_text())
    return {b["name"]: b for b in geo["bones"]}
${script}`);

it("keeps the pinned hover locators centred on the outer disc faces", async () => {
  await run(`tilt = load_tool("cube_tilt")
bones = source_bones()
assert bones["glow_front"]["locators"] == {"hover_front": [2.433, 4.3, -11.8]}
assert bones["glow_rear"]["locators"] == {"hover_rear": [2.418, 4.3, 11.8]}
for side in ("front", "rear"):
    bone = bones["glow_" + side]
    locator = bone["locators"]["hover_" + side]
    lo, hi = tilt.bounds(bone["cubes"])
    centre = (hi[0], (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2)
    assert math.dist(locator, centre) < 0.001, (side, locator, centre)
`);
});

it("keeps both wheels clear of the inner faces of their hover discs", async () => {
  await run(`tilt = load_tool("cube_tilt")
bones = source_bones()
for side in ("front", "rear"):
    _, wheel_outer = tilt.bounds(bones["wheel_" + side]["cubes"])
    disc_inner, _ = tilt.bounds(bones["glow_" + side]["cubes"])
    assert wheel_outer[0] <= disc_inner[0], (side, wheel_outer[0], disc_inner[0])
`);
});

it("keeps the stand, struts and glow inside their original per-bone envelopes", async () => {
  await run(`from collections import defaultdict
gen = load_tool("gen_scooter")
bones = source_bones()
old = {
    "stand": ([-4.043062, 0, -0.95], [4.043062, 5.34, 1.675]),
    "steer": ([-1, 4.3, -13], [1, 8, -10.6]),
    "wheel_front_strut": ([-0.25, 4.3, -12.05], [0.25, 7.95, -11.55]),
    "body": ([-0.5, 4.6, 11.3], [0.5, 8.5, 12.3]),
    "wheel_rear_stem": ([-0.3, 8.5, 11.5], [0.3, 13.26, 12.1]),
    "wheel_rear_strut": ([-0.25, 4.3, 11.55], [0.25, 8.5, 12.05]),
    "glow_front": ([1.933, -0.000623, -16.099916], [2.433, 8.599209, -7.500084]),
    "glow_rear": ([1.918, -0.000623, 7.500084], [2.418, 8.599209, 16.099916]),
}
measured = {}
offsets = defaultdict(int)
for name in gen.AREA_ORDER:
    for bone, cubes in load_tool("scooter_" + name).build().items():
        start = offsets[bone]
        offsets[bone] += len(cubes)
        if name in {"stand", "struts", "glow"}:
            measured[bone] = gen.cube_tilt.bounds(bones[bone]["cubes"][start:offsets[bone]])

feet = sorted((c["origin"], c["size"]) for c in bones["stand"]["cubes"] if c["origin"][1] == 0)
assert feet == [
    ([-4.03, 0, -0.95], [0.46, 0.9, 0.7]),
    ([3.57, 0, -0.95], [0.46, 0.9, 0.7]),
]

assert measured.keys() == old.keys()
for name, bounds in measured.items():
    for actual, original in zip(bounds, old[name], strict=True):
        assert all(abs(a - b) <= 0.5 for a, b in zip(actual, original, strict=True)), (name, bounds)
`);
});

it("limits the area to 45 source cubes and the glow to 15 cubes per pass", async () => {
  await run(`modules = [load_tool("scooter_" + name) for name in ("stand", "struts", "glow")]
assert sum(module.ALLOCATION for module in modules) <= 45
glow = modules[-1].build()
assert sum(map(len, glow.values())) <= 15
`);
});

it("binds the hinge lugs to one pale chrome texel and the feet to rubber", async () => {
  await run(`stand = load_tool("scooter_stand")
cubes = stand.build()["stand"]
lugs = [c for c in cubes if c["size"] == [0.18, 1.755, 1.05]]
assert len(lugs) == 2
for cube in lugs:
    assert set(cube["uv"]) == {"north", "south", "east", "west", "up", "down"}
    for face in cube["uv"].values():
        assert face.region == "chrome"
        assert face["uv"] == [0, 1] and face["uv_size"] == [1, 1], face
feet = [c for c in cubes if c["origin"][1] == 0]
assert len(feet) == 2
for cube in feet:
    assert {face.region for face in cube["uv"].values()} == {"rubber"}
`);
});

it("shares a compact, solid-blue lens tile for both discs in the fixed and lit passes", async () => {
  await run(`glow = load_tool("scooter_glow")
tilt = load_tool("cube_tilt")
area = glow.build()
assert not area.assemblies
visible_faces = {"east", "west", "up", "down"}
regions = set()
for side, z in (("front", glow.dims.FRONT_AXLE_Z), ("rear", glow.dims.REAR_AXLE_Z)):
    name = "glow_" + side
    cubes = area[name]
    assert len(cubes) == glow.dims.GLOW_PLATES_PER_WHEEL
    vertices = []
    for cube in cubes:
        assert set(cube["uv"]) == visible_faces
        assert cube.get("rotation", [0, 0, 0])[1:] == [0, 0]
        for _, y, pz in tilt.corners(cube):
            assert math.isclose(math.hypot(y - glow.dims.AXLE_Y, pz - z),
                                glow.dims.TYRE_RADIUS, abs_tol=0.002)
            if all(math.dist((y, pz), v) > 0.003 for v in vertices):
                vertices.append((y, pz))
        regions.update(face.region for face in cube["uv"].values())

    assert len(vertices) == 2 * len(cubes)
    shapes = []
    for filename in ("scooter", "scooter_lit"):
        path = Path(f"packs/yasu_ride_rp/models/entity/yasu_ride/{filename}.geo.json")
        bones = json.loads(path.read_text())["minecraft:geometry"][0]["bones"]
        bone = next(b for b in bones if b["name"] == name)
        assert bone["parent"] == "wheel_" + side + "_fold"
        assert len(bone["cubes"]) == len(cubes)
        assert all(set(c["uv"]) == visible_faces for c in bone["cubes"])
        shapes.append([{k: v for k, v in c.items() if k != "uv"} for c in bone["cubes"]])
    assert shapes[0] == shapes[1]

assert regions == {"glow"}
region_name, = regions
assert glow.atlas.is_lit_region(region_name)
region = glow.atlas.REGISTRY._regions[region_name]
assert region.material == glow.atlas.Material.LENS
assert (region.width, region.height) == (4, 4)
for x in range(region.width):
    for y in range(region.height):
        assert region.pixel(x, y) == (80, 170, 255, 255)
`);
});
