import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it("builds the body and running board inside the original rotated envelope", async () => {
  await python.run(`
import sys
from unittest.mock import patch
sys.path.insert(0, "tools")
from tool_loader import load_tool
body = load_tool("scooter_body")
adapter = load_tool("scooter_plates")
exported = []
add = adapter.add_plates
def record(area, bone, cubes, material, assembly, prefix):
    assert bone == "body"
    if material == body.atlas.Material.PAINT:
        assert all(c.tex is not None for c in cubes)
    count = add(area, bone, cubes, material, assembly, prefix)
    exported.extend(area[bone][-count:])
    return count
with patch.object(adapter, "add_plates", record):
    area = body.build()
assert set(area) == {"body"}
regions = body.atlas.REGISTRY._regions
for cube in exported:
    if any(regions[f.region].material == body.atlas.Material.PAINT for f in cube["uv"].values()):
        assert set(cube["uv"]) == {"south"}
assert list(map(id, exported)) == list(map(id, area["body"]))
assert len(exported) <= body.ALLOCATION == 520
assert {name: len(cs) for name, cs in area.assemblies.items()} == body.ASSEMBLIES
bones = [dict(name="body", pivot=[0,0,0], cubes=exported)]
body.kit.mirror_to_game(bones)
points = [p for c in exported for p in load_tool("cube_tilt").corners(c)]
# Generated body bone, indices 4 through 1125 on feat/scooter-plate-adapter.
old = [(-5.126333, 5.125787), (4.367451, 17.510070), (-7.202837, 18.020179)]
for axis, (lo, hi) in zip(zip(*points), old):
    assert abs(min(axis)-lo) <= .5 and abs(max(axis)-hi) <= .5, (min(axis), max(axis))
`);
});

it("keeps tinted shell shading and fixed cowl details on complementary texels", async () => {
  await python.run(`
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
body = load_tool("scooter_body")
material = body.atlas.Material
from unittest.mock import patch
bounded_tile = body._bounded_tile
limits = set()
def check_density(cube, limit):
    tile = bounded_tile(cube, limit)
    assert tile.w <= cube.size[0]*limit and tile.h <= cube.size[1]*limit
    limits.add(limit)
    return tile
body._surfaces.cache_clear()
with patch.object(body, "_bounded_tile", check_density):
    surfaces = body._surfaces()
assert limits == {4, 12}
painted = {}
shades = set()
for (assembly, finish), cubes in surfaces.items():
    if finish != material.PAINT:
        continue
    for cube in cubes:
        tile = cube.tex
        assert tile.w <= cube.size[0]*12 and tile.h <= cube.size[1]*12
        painted[cube[:4]] = tile
        for i in range(0, len(tile.rgba), 4):
            r,g,b,a = tile.rgba[i:i+4]
            assert a in (0, 255)
            if a:
                shades.add((r,g,b))
for rgb in shades:
    for channel, ivory in zip(rgb, body.atlas.PAINT_IVORY):
        assert round(ivory*body.atlas.PAINT_EDGE_FACTOR) <= channel <= ivory
assert len(shades) > 10
vent_tiles = [c for c in surfaces["body_cowl", material.RUBBER] if c.tex is not None]
assert len(vent_tiles) == 1
cube, = vent_tiles
assert cube.center[0] > 0
tile = cube.tex
paint = painted[cube[:4]]
assert tile[:2] == paint[:2]
slats = 0
previous = False
for y in range(tile.h):
    dark = []
    for x in range(tile.w):
        i = 4*(y*tile.w+x)
        if tile.rgba[i+3]:
            assert paint.rgba[i+3] == 0
            assert tile.rgba[i:i+3] == bytes(body.D.BODY_SLOT_COLOR)
            dark.append(x)
    if dark:
        assert dark == list(range(dark[0], dark[-1]+1))
    if dark and not previous:
        slats += 1
    previous = bool(dark)
assert slats == 7
`);
});

it("joins each cowl seam and keeps the floor rail outside the roll at every station", async () => {
  await python.run(`
import math, sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
body = load_tool("scooter_body")
surfaces = body._surfaces()
def path(segments):
    points = []
    for segment in segments:
        # Kit.bar extends each end by a quarter of the section width.
        half_run = segment.size[2]/2 - segment.size[0]/4
        offset = body.plates.mul(segment.basis[2], half_run)
        start = body.plates.sub(segment.center, offset)
        if points:
            assert math.dist(points[-1], start) < 1e-6
        else:
            points.append(start)
        points.append(body.plates.add(segment.center, offset))
    return points
for side in (-1, 1):
    seam = [c for c in surfaces["body_cowl", body.atlas.Material.RUBBER]
            if c.tex is None and c.center[0]*side > 0]
    assert len(path(seam)) == len(body.COWL_STATIONS)
    trim = [c for c in surfaces["body_floor", body.atlas.Material.CHROME]
            if c.size[0] == body.D.BODY_FLOOR_EDGE_SIZE and c.center[0]*side > 0]
    for (x,y,z), (station, radius, lift) in zip(path(trim), body.FLOOR_STATIONS, strict=True):
        outer_x = max(p[0] for p in body.ROLL_PROFILE)
        assert abs(z-station) < 1e-6
        assert x*side > body.D.BODY_ROLL_X + radius*(outer_x-body.D.BODY_ROLL_X)
`);
});

it("closes the upper column at its arch edges and sweeps both cowl returns inside the front lip", async () => {
  await python.run(`
import sys
from collections import defaultdict
sys.path.insert(0, "tools")
from tool_loader import load_tool
body = load_tool("scooter_body")
strips = defaultdict(list)
def record(rows, assembly, outside, **options):
    strips[assembly].append(list(rows))
body._shell(defaultdict(list), lambda *args, **kwargs: None, record)
arch, back, left, right = strips["body_frame"]
assert all(row == [section[0], section[-1]] for row, section in
           zip(back, arch[-len(back):], strict=True))
for skirt, end in ((left, 0), (right, -1)):
    edge, foot = skirt[-1]
    assert edge == foot == back[0][end]
returns = [rows for rows in strips["body_cowl"] if len(rows[0]) == 2
           and rows[-1][1][1] > rows[-1][0][1]]
assert len(returns) == 2
for ribs in returns:
    outer, inner = ribs[-1]
    assert inner[2] - outer[2] > .9 * abs(outer[0] - inner[0])
    assert all(a[1][2] > b[1][2] for a,b in zip(ribs,ribs[1:]))
`);
});
