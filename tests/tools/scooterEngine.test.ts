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
# Source-frame bounds of the engine on feat/scooter-body-plates.
old = ([-3.960619, 2.666652, 3.830348], [4.42, 6.904824, 13.311335])
bounds = load_tool("cube_tilt").bounds(cubes)
assert all(abs(a - b) <= .5 for current, base in zip(bounds, old, strict=True)
           for a, b in zip(current, base, strict=True)), bounds
`);
});

it("tilts the chrome cylinder head toward the front in the source frame", async () => {
  await python.run(`
import math
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
engine = load_tool("scooter_engine")
cylinder = engine.build().assemblies["engine_fan"][engine.FAN_SIDES + 3:]
assert math.isclose(cylinder[1]["pivot"][2], 8.51, abs_tol=.01), cylinder[1]
regions = engine.atlas.REGISTRY._regions
assert all(regions[face.region].material == engine.atlas.Material.CHROME
           for cube in cylinder for face in cube["uv"].values())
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
regions = engine.atlas.REGISTRY._regions
for cube in area.assemblies["engine_fan"][:engine.FAN_SIDES]:
    rim = regions[cube["uv"]["south"].region]
    opaque = [rim.pixel(x, y)[:3] for y in range(rim.height) for x in range(rim.width)
              if rim.pixel(x, y)[3]]
    assert opaque and all(all(c <= f for c, f in zip(rgb, engine.FIN, strict=True)) for rgb in opaque)

outlet, = [cube for cube in area.assemblies["engine_muffler"]
           if set(cube["uv"]) == {"south"} and
           math.isclose(cube["pivot"][2], engine.OUTLET_END[2] - engine.THICKNESS / 2)]
cap = regions[outlet["uv"]["south"].region]
assert {cap.pixel(x, y) for y in range(cap.height) for x in range(cap.width)
        if cap.pixel(x, y)[3]} == {(*engine.FIN, 255)}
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
`);
});

it("paints the casting details, exhaust pan seam and header collar", async () => {
  await python.run(`
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
engine = load_tool("scooter_engine")

for z, y, radius in engine.BOSSES[:2]:
    base = engine._shade(engine.CAST, .79 + .19 * (y - 2.9) / 2.2)
    for offset in (0, .9 * radius):
        color = engine._case_face((0, y, z + offset))
        assert 1 <= max(abs(a - b) for a, b in zip(color, base, strict=True)) <= 8, (z, offset)
z, y = engine.BOLTS[0]
assert engine._case_face((0, y, z)) == engine.FIN, "casting bolt"
assert engine._case_face((0, 3.73, 9.22))[0] > engine.CAST[0], "casting rib"
assert engine._pan_skin((-2, engine.PAN_SEAM_Y, 8))[0] > engine.STEEL[0], "pan seam"

mesh = engine.plates.Kit()
engine._header(mesh)
assert any(cube.tex.rgba[i] > 100 and cube.tex.rgba[i + 3] == 255
           for cube in mesh.cubes[:5] for i in range(0, len(cube.tex.rgba), 4)), "header collar"
`);
});
