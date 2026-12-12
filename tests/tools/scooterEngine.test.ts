import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it("builds the engine inside its original rotated envelope and geometry budget", async () => {
  await python.run(`
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
engine = load_tool("scooter_engine")
area = engine.build()
assert set(area) == {"body"}
cubes = area["body"]
assert len(cubes) <= engine.ALLOCATION == 130
assert sum(len(cube["uv"]) for cube in cubes) <= 390
assert {name: len(cubes) for name, cubes in area.assemblies.items()} == engine.ASSEMBLIES
assert sum(engine.ASSEMBLIES.values()) == len(cubes)
bones = [dict(name="body", pivot=[0, 0, 0], cubes=cubes,
              locators={"exhaust": engine.OUTLET_END})]
engine.kit.mirror_to_game(bones)
assert bones[0]["locators"]["exhaust"] == [2.65, 4.18, 11.15]
# Engine slice [830:1149] of the generated body bone on feat/scooter-body-plates.
old = ([-4.42, 2.666652, 3.830348], [3.960619, 6.904824, 13.311335])
bounds = load_tool("cube_tilt").bounds(cubes)
assert all(abs(a - b) <= .5 for current, base in zip(bounds, old, strict=True)
           for a, b in zip(current, base, strict=True)), bounds
`);
});

it("uses binary-alpha outlines at the density limit and recesses the lower-resolution covers", async () => {
  await python.run(`
import math
import sys
from unittest.mock import patch
sys.path.insert(0, "tools")
from tool_loader import load_tool
engine = load_tool("scooter_engine")
flat = engine.plates.Kit.flat
inner = []

def rasterize(mesh, points, paint, *, res, **kwargs):
    flat(mesh, points, paint, res=res, **kwargs)
    cube = mesh.cubes[-1]
    limit = 4 if res == engine.HIDDEN_DENSITY else 24
    assert all(n / side <= limit for n, side in zip(cube.tex[:2], cube.size))
    assert set(cube.tex.rgba[3::4]) <= {0, 255}
    assert 255 in cube.tex.rgba[3::4]
    if limit == 4:
        inner.append(cube.center[0])
    if res == engine.OUTLINE_DENSITY:
        assert all(n == math.floor(side * limit) for n, side in zip(cube.tex[:2], cube.size))

with patch.object(engine.plates.Kit, "flat", rasterize):
    area = engine.build()
assert all(math.isclose(p, x + engine.COVER_RECESS)
           for p, x in zip(inner, (engine.CASE_X[0], engine.FAN_X[0]), strict=True))
fan_discs = [cube for cube in area.assemblies["engine_fan"] if set(cube["uv"]) == {"south"}]
face = next(cube for cube in fan_discs if abs(cube["pivot"][0] - (engine.FAN_X[1] - engine.THICKNESS / 2)) < 1e-6)
region = engine.atlas.REGISTRY._regions[face["uv"]["south"].region]
pixels = [region.pixel(x, y) for y in range(region.height) for x in range(region.width)]
assert any(a == 0 for _, _, _, a in pixels)
assert any(r < 40 and a == 255 for r, _, _, a in pixels)
assert any(r > 170 and a == 255 for r, _, _, a in pixels)
`);
});

it("uses atlas chrome and paints both muffler bracket bolts into their faces", async () => {
  await python.run(`
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
engine = load_tool("scooter_engine")
assemblies = engine.build().assemblies
kick = assemblies["engine_kick"]
assert [{f.region for f in c["uv"].values()} for c in kick] == [{"chrome"}] * 7 + [{"rubber"}]
registry = engine.atlas.REGISTRY._regions
for index in range(len(engine.MOUNTS)):
    name = f"engine_mount_bolt_{index}"
    bracket, = [c for c in assemblies["engine_muffler"]
                if "east" in c["uv"] and c["uv"]["east"].region == name]
    assert bracket["uv"]["west"].region == name
    region = registry[name]
    center = region.width // 2
    rows = [region.pixel(center, y) for y in range(region.height)]
    assert rows[0] == rows[-1] == (*engine.FIN, 255)
    assert len({p for p in rows if p[0] > 150}) == 2
    assert all(region.pixel(0, y) == (*engine.FIN, 255) for y in range(region.height))

for z, y, radius in engine.BOSSES[:2]:
    base = engine._shade(engine.CAST, .79 + .19 * (y - 2.9) / 2.2)
    for offset in (0, .9 * radius):
        assert max(abs(a - b) for a, b in zip(engine._case_face((0, y, z + offset)), base)) <= 8
`);
});
