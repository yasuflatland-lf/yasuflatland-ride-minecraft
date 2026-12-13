import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const setup = `
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
shield = load_tool("scooter_shield")
k = shield.plates
from unittest.mock import patch
import math

def point(c, u, v):
    return tuple(o + (u-.5)*c.size[0]*ex + (v-.5)*c.size[1]*ey + c.size[2]/2*n
                 for o,ex,ey,n in zip(c.center,*c.basis))

def pixels(c):
    w,h,data = c.tex
    return ((i % w,i // w) for i,alpha in enumerate(data[3::4]) if alpha)

def hit(c,x,y):
    ex,ey,n = c.basis
    if abs(n[2]) < 1e-8:
        return None
    dx,dy = x-c.center[0],y-c.center[1]
    dz = (c.size[2]/2-dx*n[0]-dy*n[1])/n[2]
    u,v = (k.dot((dx,dy,dz),axis)/span+.5 for axis,span in zip((ex,ey),c.size))
    if 0 <= u < 1 and 0 <= v < 1:
        w,h,data = c.tex
        i = 4*(int(v*h)*w+int(u*w))
        if data[i+3]:
            return c.center[2]+dz,data[i]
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
plain = shield._Panels()
with patch.object(shield,"FENDER_BOLTS",()):
    shield._fender(plain)
hardware = {c[:4]:c for c in bolts}
centres = set()
for c in plain["shield_fender",shield.Material.PAINT]:
    chrome = hardware.get(c[:4])
    alpha = chrome.tex.rgba[3::4] if chrome else bytes(c.tex.w*c.tex.h)
    tinted = paint[c[:4]]
    assert tinted[:2] == c.tex[:2]
    assert all(a+b == expected for a,b,expected in
               zip(alpha,tinted.rgba[3::4],c.tex.rgba[3::4],strict=True))
    if chrome:
        centres.update(point(c,(x+.5)/c.tex.w,(y+.5)/c.tex.h) for x,y in pixels(chrome))
centroids = []
# One bolt spans a plate boundary. Adjacent 14-texel/px samples can lie on either plate.
while centres:
    cluster = {centres.pop()}
    fringe = cluster.copy()
    while fringe:
        p = fringe.pop()
        neighbors = {q for q in centres if math.dist(p,q) < .14}
        centres -= neighbors
        cluster |= neighbors
        fringe |= neighbors
    centroids.append(tuple(sum(axis)/len(cluster) for axis in zip(*cluster)))
assert len(centroids) == 2
for x,y,z in centroids:
    assert x > 0
for (z,y),(_,cy,cz) in zip(sorted(shield.D.i2m(*p) for p in ((592,378),(606,371))),
                            sorted(centroids,key=lambda p:p[2]),strict=True):
    assert math.hypot(cz-z,cy-y) < .05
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
shade = load_tool("render_preview").shade
faces = shield._surfaces()["shield_face",shield.Material.PAINT]
for y in shield.ROWS[1:]:
    for x in (-3.9,-2.5,-1.2,.6,1.2,2.5,3.9):
        for side in (-1,1):
            samples = {}
            for c in faces:
                n = c.basis[2]
                direction = -1 if c.center[1]<y else 1
                sample = next((value for step in range(11)
                               if (value := hit(c,x,y+direction*step*.01))),None)
                if n[2]*side > 0 and sample:
                    _,red = sample
                    assert round(shield.atlas.PAINT_IVORY[0]*.82) < red < shield.atlas.PAINT_IVORY[0], (x,y,side,red)
                    samples[c.center[1]<y] = red*shade(n)
            assert set(samples) == {False,True}, (x,y,side,samples)
            assert abs(samples[True]-samples[False]) <= 2, (x,y,side,samples)
red = shield.atlas.PAINT_IVORY[0]
for assembly in ("shield_ridge","shield_fender"):
    for c in shield._surfaces()[assembly,shield.Material.PAINT]:
        channels = {c.tex.rgba[(j*c.tex.w+i)*4] for i,j in pixels(c)}
        assert channels != {red} and channels != {round(red*shield.atlas.PAINT_EDGE_FACTOR)}
`);
});

it("keeps the web behind the inner shield while closing the skin at the rim", async () => {
  await python.run(`${setup}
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
inner_rows = sorted({(y,z) for face in faces[1:count:2] for x,y,z in face if x == 0})
webs = [face for face in faces[count:] if all(x == 0 for x,y,z in face)]
assert len(webs) == 2
for face in webs:
    for _,y,z in face:
        assert z <= k.lerp(inner_rows,y)-.10
`);
});

it("runs continuous blue-grey highlights across the width of every trim bar", async () => {
  await python.run(`${setup}
bars = shield.build().assemblies["shield_trim"]
assert len(bars) == 40
for bar in bars:
    for side in ("east","west","north","south"):
        face = bar["uv"][side]
        region = shield.atlas.REGISTRY._regions[face.region]
        w,h = face["uv_size"]
        row = [region.pixel(u,0) for u in range(w)]
        assert len(set(row)) >= 2
        assert all(180 <= r <= g <= b <= 235 and a == 255 for r,g,b,a in row)
        assert all([region.pixel(u,v) for u in range(w)] == row for v in range(h))
`);
});

it("keeps the centred fender arch in front of the opaque shield plates", async () => {
  await python.run(`${setup}
surfaces = shield._surfaces()
def depths(cubes):
    rays = {}
    for c in cubes:
        corners = [point(c,u,v) for u in (0,1) for v in (0,1)]
        xs,ys,_ = zip(*corners)
        for i in range(math.ceil(max(-2,min(xs))*20),math.floor(min(2,max(xs))*20)+1):
            for j in range(math.ceil(max(5,min(ys))*20),math.floor(min(10,max(ys))*20)+1):
                sample = hit(c,i/20,j/20)
                if sample:
                    rays.setdefault((i,j),[]).append(sample[0])
    return rays
front = depths(c for c in surfaces["shield_face",shield.Material.PAINT] if c.basis[2][2]<0)
arch = depths(surfaces["shield_fender",shield.Material.PAINT])
overlap = front.keys() & arch.keys()
assert len(overlap) > 1000
assert max(max(arch[q])-min(front[q]) for q in overlap) < 0
`);
});

it("keeps opaque web texels behind the horn grille", async () => {
  await python.run(`${setup}
surfaces = shield._surfaces()
horn, = surfaces["shield_ridge",shield.Material.CHROME]
webs = [c for c in surfaces["shield_ridge",shield.Material.PAINT] if abs(c.basis[2][0]) > .99999]
assert len(webs) == 2
for c in webs:
    sampled = 0
    for i,j in pixels(c):
        corners = [k.sub(point(c,u/c.tex.w,v/c.tex.h),horn.center)
                   for u in (i,i+1) for v in (j,j+1)]
        # Each web is perpendicular to the grille, at constant horn-local x.
        lateral = k.dot(corners[0],horn.basis[0])
        radius = horn.size[1]/2*shield.D.SHIELD_HORN_RIM_RADIUS
        extent = math.sqrt(radius**2-lateral**2)
        heights = [k.dot(p,horn.basis[1]) for p in corners]
        if min(heights) <= extent and max(heights) >= -extent:
            sampled += 1
            assert max(k.dot(p,horn.basis[2]) for p in corners) <= horn.size[2]/2
    assert sampled > 0
`);
});

it("ends the trailing fender returns at the hem point", async () => {
  await python.run(`${setup}
rings = shield._fender_rings()
panels = shield._Panels()
skin = panels.skin
returns = []
def record(rows,*args,**kwargs):
    paint = panels["shield_fender",shield.Material.PAINT]
    start = len(paint)
    skin(rows,*args,**kwargs)
    if len(rows[0]) == 2 and rows[0][0][2] == rings[0][0][2]:
        returns.extend(paint[start:])
with patch.object(panels,"skin",record):
    shield._fender(panels)
assert returns
lowest = min(point(c,u/c.tex.w,v/c.tex.h)[1] for c in returns for i,j in pixels(c)
             for u in (i,i+1) for v in (j,j+1))
assert lowest >= rings[0][0][1], lowest
`);
});
