import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const setup = `
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
shield = load_tool("scooter_shield")
`;

it("keeps the pressed shield and steering fender in their original envelopes", async () => {
  await python.run(`${setup}
area = shield.build()
# Use the pre-rebuild shield and fender bounds so unrelated cubes on these bones cannot hide drift.
bounds = {
    "body": [(-4.604580,4.660718),(4.319992,17.631826),(-10.361322,-3.865730)],
    "steer": [(-2.474205,2.474205),(4.372000,10.610000),(-16.302933,-6.118279)],
}
assert set(area) == set(bounds)
assert sum(map(len,area.values())) <= shield.ALLOCATION == 330
assert {name:len(cs) for name,cs in area.assemblies.items()} == shield.ASSEMBLIES
for assembly,cubes in area.assemblies.items():
    bone = "steer" if assembly == "shield_fender" else "body"
    assert set(map(id,cubes)) <= set(map(id,area[bone]))
for bone,cubes in area.items():
    shield.kit.mirror_to_game([dict(name=bone,pivot=[0,0,0],cubes=cubes)])
    corners = [p for c in cubes for p in load_tool("cube_tilt").corners(c)]
    for axis,(lo,hi) in zip(zip(*corners),bounds[bone],strict=True):
        assert abs(min(axis)-lo) <= .5 and abs(max(axis)-hi) <= .5
`);
});

it("partitions fender hardware from shaded paint and keeps the horn grille and crown", async () => {
  await python.run(`${setup}
surfaces = shield._surfaces()
paint = {}
shades = set()
for (assembly,material),cubes in surfaces.items():
    for c in cubes:
        if not c.tex:
            continue
        assert set(c.tex.rgba[3::4]) <= {0,255}
        assert max(c.tex.w/c.size[0], c.tex.h/c.size[1]) <= 32
        if material == shield.Material.PAINT:
            assert max(c.tex.w/c.size[0], c.tex.h/c.size[1]) < 24
            paint[c[:4]] = c.tex
            data = c.tex.rgba
            shades.update(tuple(data[i:i+3]) for i in range(0,len(data),4) if data[i+3])
assert len(shades) > 10
for rgb in shades:
    for c,base in zip(rgb,shield.atlas.PAINT_IVORY):
        assert round(base*shield.atlas.PAINT_EDGE_FACTOR) <= c <= base
bolts = surfaces["shield_fender",shield.Material.CHROME]
assert bolts
for c in bolts:
    other = paint[c[:4]]
    assert c.tex[:2] == other[:2]
    assert all(a+b <= 255 for a,b in zip(c.tex.rgba[3::4],other.rgba[3::4]))
horn, = surfaces["shield_ridge",shield.Material.CHROME]
slot = bytes((*shield.D.SHIELD_HORN_SLOT_COLOR,255))
def slots(y):
    row = horn.tex.rgba[y*horn.tex.w*4:(y+1)*horn.tex.w*4]
    return sum(row[i:i+4] == slot and (i==0 or row[i-4:i] != slot) for i in range(0,len(row),4))
assert max(map(slots,range(horn.tex.h))) == shield.D.SHIELD_HORN_SLOT_COUNT
crown, = surfaces["shield_fender",shield.Material.RUBBER]
assert all(any(crown.tex.rgba[4*(y*crown.tex.w+x)+3] for y in range(crown.tex.h))
           for x in range(crown.tex.w))
`);
});

it("aligns every valance plate with the wheel opening", async () => {
  await python.run(`${setup}
from unittest.mock import patch
import math
rings = shield._fender_rings()
expected = {(a[j],b[j]) for a,b in zip(rings,rings[1:]) for j in (0,-1)}
seen = set()
panels = shield._Panels()
add = panels.panel
def check(points,assembly,normal,density,axis,*args,**kwargs):
    edge = tuple(points[:2])
    if edge in expected:
        tangent = shield.plates.norm(shield.plates.sub(edge[1],edge[0]))
        assert math.isclose(abs(shield.plates.dot(tangent,shield.plates.norm(axis))), 1)
        assert kwargs["margin"] == 0
        seen.add(edge)
    return add(points,assembly,normal,density,axis,*args,**kwargs)
with patch.object(panels,"panel",check):
    shield._fender(panels)
assert seen == expected
`);
});

it("separates the trailing valance paint faces by at least 0.01 model pixels on both sides", async () => {
  await python.run(`${setup}
from unittest.mock import patch
k = shield.plates
rings = shield._fender_rings()
panels = shield._Panels()
add = panels.panel
paint = panels["shield_fender",shield.Material.PAINT]
faces = {}
def record(points,*args,**kwargs):
    add(points,*args,**kwargs)
    faces[tuple(points)] = paint[-1]
with patch.object(panels,"panel",record):
    shield._fender(panels)
a,b = rings[:2]
for end,inner in ((0,1),(-1,-2)):
    p,q = a[end],b[end]
    top_a,top_b = a[inner],b[inner]
    mid_a,mid_b = (k.mul(k.add(lo,hi),.5) for lo,hi in ((p,top_a),(q,top_b)))
    upper = faces[mid_a,mid_b,top_b,top_a]
    hem = faces[p,q,mid_b,mid_a]
    normal = hem.basis[2]
    assert k.dot(normal,upper.basis[2]) > .999999
    def surface(cube):
        return k.add(cube.center,k.mul(cube.basis[2],cube.size[2]/2))
    assert k.dot(normal,k.sub(surface(hem),surface(upper))) >= .01
`);
});

it("matches lit ivory across the row seams on both sides of the pressing", async () => {
  await python.run(`${setup}
k = shield.plates
faces = shield._surfaces()["shield_face",shield.Material.PAINT]
for y in (8.4,10.1,11.7,13.3,14.8):
    for side in (-1,1):
        samples = {}
        for c in faces:
            ex,ey,n = c.basis
            if n[2]*side <= 0:
                continue
            dx,dy = 1.2-c.center[0],y-c.center[1]
            delta = (dx,dy,-(dx*n[0]+dy*n[1])/n[2])
            u,v = (k.dot(delta,axis)/span+.5 for axis,span in zip((ex,ey),c.size))
            if not (0 <= u < 1 and 0 <= v < 1):
                continue
            w,h,data = c.tex
            i = 4*(int(v*h)*w+int(u*w))
            if data[i+3]:
                samples[c.center[1]<y] = data[i]*shield._diffuse(n)
        assert set(samples) == {False,True}
        assert abs(samples[True]-samples[False]) <= 2
`);
});

it("keeps the web behind the inner shield while closing the skin at the rim", async () => {
  await python.run(`${setup}
from unittest.mock import patch
import math
faces = []
def record(sheet, points, *args, **kwargs):
    faces.append(points)
    return flat(sheet, points, *args, **kwargs)
flat = shield.plates.Kit.flat
with patch.object(shield.plates.Kit, "flat", record):
    shield._leg_shield(shield._Panels())
count = shield.ASSEMBLIES["shield_face"]
for outer,inner in zip(faces[:count:2],faces[1:count:2],strict=True):
    for (x,y,z),(xx,yy,zz) in zip(outer,reversed(inner),strict=True):
        assert (x,y) == (xx,yy)
        if x == 0:
            assert zz-z >= .1
        if abs(x) == shield.D.SHIELD_HALF_WIDTH:
            assert math.isclose(zz,z)
`);
});

it("maps the blue-grey chrome bead at a consistent pitch along every trim bar", async () => {
  await python.run(`${setup}
bars = shield.build().assemblies["shield_trim"]
for bar in bars:
    length = bar["size"][1]
    for side in ("east","west","north","south"):
        face = bar["uv"][side]
        region = shield.atlas.REGISTRY._regions[face.region]
        w,h = face["uv_size"]
        assert w == 1 and h % 4 == 0 and 4 <= h <= region.height
        assert abs(h/4-length/.36) <= .5 or h == 4
        colors = [region.pixel(0,v) for v in range(h)]
        assert colors == colors[:4]*(h//4)
        assert colors[:4] == [(220,226,229,255),(180,192,198,255),
                              (127,140,148,255),(200,209,214,255)]
`);
});
