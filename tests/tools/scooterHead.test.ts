import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const setup = `import math, sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
head = load_tool("scooter_head")
`;

it("preserves the measured head envelopes and both rider grip endpoints", async () => {
  await python.run(`${setup}
area = head.build()
# Rotated corners from the replaced head model.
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
regions = {r.name:r.material for r in head.atlas.REGISTRY.regions()}
for side in (-1,1):
    leather = [load_tool("cube_tilt").corners(c) for c in area["steer"]
               if c["pivot"][0]*side > 0 and regions[next(iter(c["uv"].values())).region] == head.M.LEATHER]
    sleeves = [sorted(points,key=lambda p: side*p[0]) for points in leather
               if max(p[0] for p in points)-min(p[0] for p in points) > 1]
    assert len(sleeves) == 8 and len(leather) == 9
    for start,(x,y) in ((0,(3.85,18.5725)),(4,(5.65,18.3025))):
        center = head._center([p for sleeve in sleeves for p in sleeve[start:start+4]])
        # The rectangular bounds extend 0.012 px past the octagon on the sloping axis.
        assert math.dist(center,(side*x,y,-5.2)) < .013, (side,center)
assert sum(map(len, area.values())) == head.ALLOCATION
assert len(area["headlights"]) <= 40
# Check the rounded geometry: a half-thousandth pivot error can move a strip across its neighbour.
bands = []
for cube in area["headlights"]:
    corners = load_tool("cube_tilt").corners(cube)
    ys = [p[1] for p in corners]
    cy = head.dims.i2m(*head.dims.HEAD_LAMP_PHOTO)[1]
    nearest = max(0,min(ys)-cy,cy-max(ys))
    needed = math.sqrt(head.LENS_OPENING**2-nearest**2)
    xs = [p[0] for p in corners]
    assert min(-min(xs),max(xs)) >= needed-.001
    assert max(math.hypot(p[0],p[1]-cy) for p in corners) <= 1.44*math.cos(math.pi/20)+.001
    bands.append((min(ys),max(ys)))
for (_,top),(bottom,_) in zip(sorted(bands),sorted(bands)[1:]):
    assert abs(top-bottom) < 1e-6
assert {name: len(cubes) for name, cubes in area.assemblies.items()} == head.ASSEMBLIES
`);
});

it("keeps the joint and collar in front of the shield across their measured height", async () => {
  await python.run(`${setup}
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
# Samples of the replaced head model's joint leading edge and the collar's centre z minus radius.
for y,expected_z in ((16.55,-7.47),(16.85,-7.36),(17.14,-7.254),(17.16,-7.244),(17.35,-7.30),
                 (17.60,-7.2225),(17.85,-7.145),(18.10,-7.0675),(18.35,-6.99)):
    for x in (-.20,0,.20):
        z = front_depth(x,y)
        assert abs(z-expected_z) <= .005, (x,y,z,expected_z)
`);
});

it("partitions the bib ferrules and shades the painted plates within the ivory range", async () => {
  await python.run(`${setup}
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
    x = c.center[0]
    _,high,low,front,back = head.BIB[-1]
    ring = [(x,(high+low+(high-low)*math.cos(a))/2,(front+back+(back-front)*math.sin(a))/2)
            for a in head._angles(12)]
    reference = head.plates.Kit()
    head._panel(reference,ring,(x,0,0),lambda p: head.WHITE,axis=(0,1,0))
    full = reference.cubes[0].tex
    assert full[:2] == fixed[:2]
    assert bytes(a|b for a,b in zip(fixed.rgba[3::4],tinted.rgba[3::4])) == full.rgba[3::4]
    assert fixed[:2] == tinted[:2]
    assert 255 in fixed.rgba[3::4] and 255 in tinted.rgba[3::4]
    assert all(not (a and b) for a,b in zip(fixed.rgba[3::4],tinted.rgba[3::4]))
`);
});

it("keeps the dial on a shallow seat and the mirror glass dark inside its rim", async () => {
  await python.run(`${setup}
groups = head._surfaces()
up = (0,math.cos(head.dims.HEAD_METER_TILT),math.sin(head.dims.HEAD_METER_TILT))
seat = head.dims.HEAD_METER_POSITION
heights = []
for material in (head.M.CHROME,head.M.PLATE):
    for c in groups["head_meter",material].cubes:
        heights.append(head.plates.dot(head.plates.sub(c.center,seat),up)+c.size[2]/2)
assert min(heights) >= 0 and max(heights) <= .10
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
discs = [(material,c) for (name,material),sheet in groups.items() if name == "head_mirrors"
         for c in sheet.cubes if c.tex and min(c.size[:2]) > 1.5]
assert len(groups["head_mirrors",head.M.LENS].cubes) == 2
assert len(discs) == 4
for material,c in discs:
    pixels = c.tex.rgba
    if c.basis[2][2] > 0:
        assert material == head.M.LENS
        assert load_tool("scooter_textures").MER_BY_MATERIAL[material].rgba()[:3] == (0,0,35)
        assert {tuple(pixels[i:i+3]) for i in range(0,len(pixels),4) if pixels[i+3]} == {(21,22,23)}
    else:
        assert material == head.M.CHROME
        def back_sample(height):
            # Image-space rows on a plate increase along its second model axis.
            row = int((.5+height*c.basis[1][1]/c.size[1])*c.tex.h)
            offset = 4*(row*c.tex.w+c.tex.w//2)
            return pixels[offset]
        assert back_sample(.26) < 80 and back_sample(-.35) > 180
`);
});

it("separates adjacent miter faces on both sides of every chrome rim", async () => {
  await python.run(`${setup}
built = head.build()
for name,count in (("head_lamp",20),("head_meter",18),("head_mirrors",20)):
    rims = [c for c in built.assemblies[name] if len(c["uv"])==3 and ("up" in c["uv"] or "down" in c["uv"])]
    assert len(rims) == count*(2 if name == "head_mirrors" else 1)
    for start in range(0,len(rims),count):
        ring = [load_tool("cube_tilt").corners(c) for c in rims[start:start+count]]
        normal = head.plates.norm(head.plates.sub(ring[0][4],ring[0][0]))
        for i,corners in enumerate(ring):
            for face in (slice(0,4),slice(4,8)):
                levels = [head.plates.dot(p,normal) for p in corners[face]]
                adjacent = [head.plates.dot(p,normal) for p in ring[i-1][face]]
                gap = max(min(levels)-max(adjacent),min(adjacent)-max(levels))
                assert .002 <= gap <= .01, (name,i,gap)
`);
});

it("embeds the meter bezel underside within the painted casting", async () => {
  await python.run(`${setup}
groups = head._surfaces()
kit = head.plates
casting = groups["head_bib",head.M.PAINT].cubes
def hits(point,direction):
    for plate in casting:
        u,v,n = plate.basis
        slope = kit.dot(direction,n)
        if abs(slope) < 1e-7:
            continue
        delta = kit.sub(point,plate.center)
        height = (plate.size[2]/2-kit.dot(delta,n))/slope
        local = kit.add(delta,kit.mul(direction,height))
        tex = plate.tex
        x,y = [math.floor((.5+kit.dot(axis,local)/size)*span)
               for axis,size,span in zip((u,v),plate.size,(tex.w,tex.h))]
        if 0 <= x < tex.w and 0 <= y < tex.h and tex.rgba[4*(y*tex.w+x)+3]:
            yield height
for rim in groups["head_meter",head.M.CHROME].cubes:
    u,v,n = rim.basis
    def check_bottom(u_fraction,v_fraction):
        p = kit.add(rim.center,kit.add(kit.mul(u,rim.size[0]*u_fraction),
                                      kit.mul(v,rim.size[1]*v_fraction)))
        depths = list(hits(p,n))
        bottom = -rim.size[2]/2
        assert depths and min(depths) < bottom < max(depths), (p,bottom,depths)
    # The outer chrome sidewall also spans the transparent corners of the miter tile.
    for i in range(2*rim.tex.w+1):
        check_bottom(i/(2*rim.tex.w)-.5,.5 if rim.group == "up" else -.5)
    for j in range(2*rim.tex.h):
        for i in range(2*rim.tex.w):
            if not rim.tex.rgba[4*((j//2)*rim.tex.w+i//2)+3]:
                continue
            check_bottom((i+.5)/(2*rim.tex.w)-.5,(j+.5)/(2*rim.tex.h)-.5)
`);
});

it("matches game-lit texels across shared lamp neck edges", async () => {
  await python.run(`${setup}
from collections import defaultdict
from unittest.mock import patch
from render_preview import shade
kit = head.plates
groups = defaultdict(kit.Kit)
edges = defaultdict(list)
panel = head._panel
def collect(sheet,points,*args,**kwargs):
    panel(sheet,points,*args,**kwargs)
    if sheet is not groups["head_headset",head.M.PAINT]:
        return
    c = sheet.cubes[-1]
    for i,p in enumerate(points):
        edge = tuple(sorted((p,points[i-1])))
        delta = kit.sub(head._center(edge),c.center)
        u,v = [min(span-1,max(0,int((.5+kit.dot(delta,axis)/size)*span)))
               for axis,size,span in zip(c.basis,c.size,c.tex[:2])]
        offset = 4*(v*c.tex.w+u)
        assert c.tex.rgba[offset+3]
        edges[edge].append([channel*shade(c.basis[2]) for channel in c.tex.rgba[offset:offset+3]])
with patch.object(head,"_panel",collect):
    head._casting(groups)
seams = [max(abs(a-b) for a,b in zip(*values)) for values in edges.values() if len(values)==2]
assert len(seams) >= 32
assert max(seams) < 4, max(seams)
`);
});
