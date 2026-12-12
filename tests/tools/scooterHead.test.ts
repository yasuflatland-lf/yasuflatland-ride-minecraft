import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

it("preserves the measured head envelopes and both rider grip endpoints", async () => {
  await python.run(`
import math, sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
head = load_tool("scooter_head")
area = head.build()
# Rotated corners from feat/scooter-body-plates source geometry, steer[133:570] and headlights[:73].
bounds = {
    "steer": [(-6.087259, 6.087016), (16.402, 24.652796), (-8.751377, -4.573231)],
    "headlights": [(-1.471114, 1.471114), (18.398886, 21.340984), (-9.205, -8.694110)],
}
assert set(area) == set(bounds)
axes = {"north":(0,1),"south":(0,1),"east":(2,1),"west":(2,1),"up":(0,2),"down":(0,2)}
for cubes in area.values():
    for cube in cubes:
        for side,face in cube["uv"].items():
            for span,axis in zip(face["uv_size"],axes[side]):
                assert abs(span) <= 24*cube["size"][axis], (side,span,cube["size"])

for bone, cubes in area.items():
    head.kit.mirror_to_game([dict(name=bone, pivot=[0,0,0], cubes=cubes)])
    points = [p for cube in cubes for p in load_tool("cube_tilt").corners(cube)]
    for axis, (lo, hi) in zip(zip(*points), bounds[bone]):
        assert abs(min(axis)-lo) <= .5 and abs(max(axis)-hi) <= .5, (bone, min(axis), max(axis))
# The rider pose depends on the centre of the leather sleeve at both ends.
from collections import defaultdict
from unittest.mock import patch
groups = defaultdict(head.plates.Kit)
centers = set()
def record(sheet, rings, *args):
    if sheet is groups["head_controls", head.M.LEATHER]:
        centers.update(tuple(round(v,5) for v in head._center(ring)) for ring in rings)
with patch.object(head, "_shell", record):
    for side in (-1,1):
        head._controls(groups,side)
assert centers == {(side*x,y,-5.2) for side in (-1,1) for x,y in ((3.85,18.5725),(5.65,18.3025))}
assert sum(map(len, area.values())) == head.ALLOCATION
assert len(area["headlights"]) <= 40
# Check the rounded geometry: a half-thousandth pivot error can move a strip across its neighbour.
bands = []
for cube in area["headlights"]:
    ys = [p[1] for p in load_tool("cube_tilt").corners(cube)]
    bands.append((min(ys),max(ys)))
for (_,top),(bottom,_) in zip(sorted(bands),sorted(bands)[1:]):
    assert abs(top-bottom) < 1e-6
assert {name: len(cubes) for name, cubes in area.assemblies.items()} == head.ASSEMBLIES
`);
});

it("keeps the joint and collar in front of the shield across their measured height", async () => {
  await python.run(`
import math, sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
head = load_tool("scooter_head")
collar = head._surfaces()["head_collar",head.M.PAINT]
# Trace model -z at three points across the casting. Only an opaque
# forward-facing texel counts, including on the joint below the collar.
def front_depth(x,y):
    hits = []
    for plate in collar.cubes:
        u,v,n = plate.basis
        if n[2] >= -1e-6:
            continue
        cx,cy,cz = plate.center
        dz = (plate.size[2]/2 - n[0]*(x-cx) - n[1]*(y-cy))/n[2]
        delta = (x-cx,y-cy,dz)
        tile = plate.tex
        col = math.floor((.5+head.plates.dot(u,delta)/plate.size[0])*tile.w)
        row = math.floor((.5+head.plates.dot(v,delta)/plate.size[1])*tile.h)
        if 0 <= col < tile.w and 0 <= row < tile.h and tile.rgba[4*(row*tile.w+col)+3]:
            hits.append(cz+dz)
    return min(hits)
# Samples of the base JOINT leading edge and the collar's centre z minus radius.
for y,base_z in ((16.55,-7.47),(16.85,-7.36),(17.14,-7.254),(17.16,-7.244),(17.35,-7.30),
                 (17.60,-7.2225),(17.85,-7.145),(18.10,-7.0675),(18.35,-6.99)):
    for x in (-.20,0,.20):
        z = front_depth(x,y)
        assert abs(z-base_z) <= .005, (x,y,z,base_z)
`);
});

it("partitions the bib ferrules and shades the painted plates within the ivory range", async () => {
  await python.run(`
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
head = load_tool("scooter_head")
groups = head._surfaces()
shades = set()
paint = {}
for (assembly,material), sheet in groups.items():
    for c in sheet.cubes:
        if c.tex is None:
            continue
        assert set(c.tex.rgba[3::4]) <= {0,255}
        assert c.tex.w <= 24*c.size[0] and c.tex.h <= 24*c.size[1]
        if material == head.M.PAINT:
            paint[c[:4]] = c.tex
            rgba = c.tex.rgba
            shades.update(tuple(rgba[i:i+3]) for i in range(0,len(rgba),4) if rgba[i+3])
assert len(shades) > 10
ivory = head.atlas.PAINT_IVORY
for rgb in shades:
    low = max(head.atlas.PAINT_EDGE_FACTOR, *((v-.5)/base for v,base in zip(rgb,ivory)))
    high = min(1., *((v+.5)/base for v,base in zip(rgb,ivory)))
    assert low <= high
for c in groups["head_bib",head.M.RUBBER].cubes:
    fixed,tinted = c.tex,paint[c[:4]]
    assert fixed[:2] == tinted[:2]
    assert 255 in fixed.rgba[3::4] and 255 in tinted.rgba[3::4]
    assert all(not (a and b) for a,b in zip(fixed.rgba[3::4],tinted.rgba[3::4]))
`);
});

it("keeps the dial on a shallow seat and the mirror glass dark inside its rim", async () => {
  await python.run(`
import math, sys
sys.path.insert(0,"tools")
from tool_loader import load_tool
head = load_tool("scooter_head")
groups = head._surfaces()
up = (0,math.cos(head.dims.HEAD_METER_TILT),math.sin(head.dims.HEAD_METER_TILT))
seat = head.dims.HEAD_METER_POSITION
heights = []
for material in (head.M.CHROME,head.M.PLATE):
    for c in groups["head_meter",material].cubes:
        for sign in (-1,1):
            for end in (-1,1):
                p = head.plates.add(c.center,head.plates.add(head.plates.mul(c.basis[0],sign*c.size[0]/2),
                                                           head.plates.mul(c.basis[1],end*c.size[1]/2)))
                heights.append(head.plates.dot(head.plates.sub(p,seat),up))
assert min(heights) >= -.05 and max(heights) <= .10
# Sample the finished tile midway along each printed tick and in the light
# space beside it. The needle crosses one tick on its way to the scale.
dial, = groups["head_meter",head.M.PLATE].cubes
def dial_sample(angle):
    r = .51*64/96
    u = int((.5+r*math.cos(angle)/dial.size[0])*dial.tex.w)
    v = int((.5+r*math.sin(angle)/dial.size[1])*dial.tex.h)
    offset = 4*(v*dial.tex.w+u)
    return dial.tex.rgba[offset:offset+3]
for tick in range(13):
    angle = math.pi*(.75+tick/8)
    dark = dial_sample(angle)
    light = dial_sample(angle+math.pi/16)
    assert dark[1]+30 < light[1], (tick,dark,light)
assert any(r > g+60 for r,g in zip(dial.tex.rgba[::4],dial.tex.rgba[1::4]))
discs = [c for c in groups["head_mirrors",head.M.CHROME].cubes if c.tex and min(c.size[:2]) > 1.5]
assert len(discs) == 4
for c in discs:
    pixels = c.tex.rgba
    if c.basis[2][2] > 0:
        assert {tuple(pixels[i:i+3]) for i in range(0,len(pixels),4) if pixels[i+3]} == {(21,22,23)}
    else:
        def back_sample(height):
            # Image-space rows on a plate increase along its second model axis.
            row = int((.5+height*c.basis[1][1]/c.size[1])*c.tex.h)
            offset = 4*(row*c.tex.w+c.tex.w//2)
            return pixels[offset]
        assert back_sample(.26) < 80 and back_sample(-.35) > 180
`);
});
