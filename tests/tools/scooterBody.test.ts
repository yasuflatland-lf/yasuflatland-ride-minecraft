import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const checkBody = (script: string) =>
  python.run(`
import math, sys
from collections import defaultdict
from unittest.mock import patch
sys.path.insert(0, "tools")
from tool_loader import load_tool
body = load_tool("scooter_body")
p = body.plates
${script}
`);

it("builds the body and running board inside the original rotated envelope", async () => {
  await checkBody(`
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
# Old scooter_body plus scooter_floor bounding box on main at efc79a96d.
old = [(-5.126376, 5.126376), (4.367563, 17.509751), (-7.203091, 18.020404)]
for axis, (lo, hi) in zip(zip(*points), old):
    assert abs(min(axis)-lo) <= .5 and abs(max(axis)-hi) <= .5, (min(axis), max(axis))
`);
});

it("keeps tinted shell shading and fixed cowl details on complementary texels", async () => {
  await checkBody(`
material = body.atlas.Material
surfaces = body._surfaces()
painted = {}
shades = set()
area = brightness = 0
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
                footprint = cube.size[0]*cube.size[1]/(tile.w*tile.h)
                area += footprint
                brightness += footprint*r/body.atlas.PAINT_IVORY[0]
assert .94 <= brightness/area <= .98
for rgb in shades:
    for channel, ivory in zip(rgb, body.atlas.PAINT_IVORY):
        assert round(ivory*body.atlas.PAINT_EDGE_FACTOR) <= channel <= ivory
assert len(shades) > 10
palette = load_tool("dye_palette")
assert len({palette.tint(rgb,palette.dye("black")) for rgb in shades}) >= 5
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
        # The vent polygon fills this rectangular plate.
        assert sorted((tile.rgba[i+3], paint.rgba[i+3])) == [0, 255]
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
  await checkBody(`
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
  await checkBody(`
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
           and rows[-1][1][2]-rows[-1][0][2] > .5]
assert len(returns) == 2
for ribs in returns:
    outer, inner = ribs[-1]
    assert inner[2] - outer[2] > .9 * abs(outer[0] - inner[0])
    assert all(a[1][2] > b[1][2] for a,b in zip(ribs,ribs[1:]))
`);
});

it("overlaps the shared section edges of every arch cell at the column rim", async () => {
  await checkBody(`
strips = []
body._shell(defaultdict(list), lambda *args, **kwargs: None,
            lambda rows, assembly, *args, **kwargs: strips.append(rows) if assembly == "body_frame" else None)
lower, rim = strips[0][-2:]
cells = [frozenset((a,b,c,d)) for a,b,c,d in zip(lower,lower[1:],rim,rim[1:])]
covered = defaultdict(set)
flat = p.Kit.flat
def record(sheet, points, *args, **kwargs):
    flat(sheet, points, *args, **kwargs)
    vertices = frozenset(map(tuple,points))
    for cell in cells:
        if vertices <= cell:
            cube, = sheet.cubes
            for axis, size in zip(cube.basis[:2], cube.size):
                for q in points:
                    gap = size/2 - abs(p.dot(p.sub(q,cube.center),axis))
                    assert gap >= .035 - 1e-8, (q,gap)
            covered[cell].update(vertices)
with patch.object(p.Kit, "flat", record):
    body._surfaces.__wrapped__()
assert all(covered[cell] == cell for cell in cells)
`);
});

it("caps the static upper column with one outward-facing paint plate at the rim", async () => {
  await checkBody(`
strips = defaultdict(list)
def record(rows, assembly, outside, **options):
    strips[assembly].append(list(rows))
body._shell(defaultdict(list), lambda *args, **kwargs: None, record)
arch, back, *_ = strips["body_frame"]
rim = arch[-1]
run = p.sub(back[-1][0], back[-2][0])
paint = body._surfaces()["body_frame", body.atlas.Material.PAINT]
cap, = [c for c in paint if p.dot(c.basis[2], p.norm(run)) > .99 and
        math.dist(c.center, rim[2]) < .6]
across, depth, normal = cap.basis
face = p.add(cap.center, p.mul(normal, cap.size[2]/2))
assert all(abs(p.dot(p.sub(q,face),normal)) < 1e-6 for q in rim)
assert math.isclose(cap.size[0], math.dist(rim[0],rim[-1]))
polygon = [(p.dot(p.sub(q,face),across), p.dot(p.sub(q,face),depth)) for q in rim]
w,h = cap.size[:2]
tw,th = cap.tex.w,cap.tex.h
# The bounded tile samples the nearest centre in the original Kit.flat raster.
sw,sh = (max(2,math.ceil(size*body.TEXEL_LIMIT)) for size in (w,h))
checked = 0
for y in range(th):
    for x in range(tw):
        u,v = (x+.5)/tw, (y+.5)/th
        if not p.in_poly((u-.5)*w,(v-.5)*h,polygon):
            continue
        sx,sy = (int(u*sw)+.5)/sw, (int(v*sh)+.5)/sh
        q = p.add(face,p.add(p.mul(across,(sx-.5)*w),p.mul(depth,(sy-.5)*h)))
        i = 4*(y*tw+x)
        assert tuple(cap.tex.rgba[i:i+4]) == (*body._paint(q,normal,normal),255), (x,y)
        checked += 1
assert checked > 4
`);
});

it("winds adjacent cowl cells outward, joins projected corners and seats the bead", async () => {
  await checkBody(`
shell = body._shell
def inspect(groups, panel, skin):
    def check(rows, assembly, outside, **opts):
        if not opts.get("cowl"):
            return skin(rows, assembly, outside, **opts)
        side = outside(*rows[:2], 0)[0]
        for xi,row in zip(body.COWL_STATIONS[1:-1],rows[1:-1],strict=True):
            for j,(t,q) in enumerate(zip(body.COWL_SECTIONS,row,strict=True)):
                if side < 0 or not (132 <= xi <= 250 and 2 <= j <= 4):
                    assert q == body._cowl_point(xi,t,side)
        faces = {}
        flat = p.Kit.flat
        def record(sheet, points, *args, **kwargs):
            flat(sheet, points, *args, **kwargs)
            if not sheet.cubes:
                return
            cube, = sheet.cubes
            faces[frozenset(map(tuple,points))] = (cube,tuple(map(tuple,points)))
        with patch.object(p.Kit, "flat", record):
            skin(rows, assembly, outside, **opts)
        edges, shared = {}, defaultdict(list)
        crowns = []
        for i,(a,b) in enumerate(zip(rows,rows[1:])):
            for j in range(len(a)-1):
                if opts["skip"](i,j):
                    continue
                vertices = tuple(map(tuple,(a[j],a[j+1],b[j+1],b[j])))
                polys = [key for key in faces if key.issubset(vertices)]
                assert sorted(map(len,polys)) in ([4],[3,3])
                for key in polys:
                    cube, poly = faces.pop(key)
                    n = cube.basis[2]
                    if j == 0:
                        assert n[1] > 0
                        if vertices[0] in poly and vertices[3] in poly:
                            crowns.append(cube)
                    if j == 2:
                        assert side*n[0] > 0
                    for q,r in zip(poly,(*poly[1:],poly[0])):
                        edge = frozenset((q,r))
                        if edge in edges:
                            assert edges[edge] == (r,q)
                        edges[edge] = (q,r)
                        shared[q].append(p.sub(q,p.mul(n,p.dot(n,p.sub(q,cube.center)))))
        assert not faces
        if side == 1:
            vent, = (c for c in original["body_cowl",body.atlas.Material.RUBBER] if c.tex)
            n = vent.basis[2]
            center = p.add(vent.center,p.mul(n,vent.size[2]/2))
            for xi,row in zip(body.COWL_STATIONS,rows,strict=True):
                if 132 <= xi <= 250:
                    for q in row[2:5]:
                        shared[tuple(q)].append(p.sub(q,p.mul(n,p.dot(n,p.sub(q,center)))))
        assert max(math.dist(a,b) for qs in shared.values() for a in qs for b in qs) <= .025
        bead = [c for c in original["body_cowl",body.atlas.Material.RUBBER]
                if not c.tex and c.center[0]*side > 0]
        for segment, crown in zip(bead,crowns,strict=True):
            n = crown.basis[2]
            distance = p.dot(n,p.sub(segment.center,crown.center))
            reach = sum(abs(p.dot(n,v))*size/2 for v,size in zip(segment.basis[:2],segment.size))
            assert 0 < distance <= reach
    shell(groups, panel, check)
original = body._surfaces()
with patch.object(body,"_shell",inspect):
    body._surfaces.__wrapped__()
`);
});

it("retains crown winding across a tangent to the lateral outward hint", async () => {
  await checkBody(`
# This crown turns through horizontal, as the photo-profile crowns do before projection.
def crown(groups, panel, skin):
    rows = [[(x,y,z) for x,y in ((0,0),(1,-.1),(2,0))] for z in (1,0)]
    skin(rows,"body_cowl",lambda *_:(1,0,0),cowl=True)
with patch.object(body,"_shell",crown):
    crowns = body._surfaces.__wrapped__()["body_cowl",body.atlas.Material.PAINT]
assert len(crowns) == 2
assert all(c.basis[2][1] > .99 for c in crowns)
`);
});

it("preserves the taper of every shipped triangular panel", async () => {
  await checkBody(`
triangles = set()
flat = p.Kit.flat
def record(sheet, points, *args, **kwargs):
    flat(sheet, points, *args, **kwargs)
    if len(set(map(tuple,points))) == 3 and sheet.cubes:
        c, = sheet.cubes
        center = p.sub(c.center,p.mul(c.basis[2],c.size[2]/2))
        triangles.add((c.basis,c.size,center))
with patch.object(p.Kit,"flat",record):
    surfaces = body._surfaces.__wrapped__()
checked = set()
for (_,material), cubes in surfaces.items():
    if material != body.atlas.Material.PAINT:
        continue
    for c in cubes:
        if (c.basis,c.size,c.center) not in triangles:
            continue
        w,h,data = c.tex
        opaque = [(i%w,i//w) for i,a in enumerate(data[3::4]) if a]
        xs,ys = zip(*opaque)
        assert len(opaque) < (max(xs)-min(xs)+1)*(max(ys)-min(ys)+1), (c.center,w,h)
        checked.add((c.basis,c.size,c.center))
assert checked == triangles and checked
`);
});

it("brightens rising paint and compensates for directional facet lighting", async () => {
  await checkBody(`
paint = body._paint
face = (1,0,0)
up = p.norm((1,.4,0))
point = (0,6,0)
assert paint(point,up,face)[0] > paint(point,up,up)[0]
low, high = (paint((0,y,0),face,face)[0] for y in (5.5,13))
assert (high-low)/body.atlas.PAINT_IVORY[0] >= .08
corrected = 0
def sample(point, normal, facet):
    global corrected
    color = paint(point,normal,facet)
    if normal[1] > facet[1] >= 0 and color[0] > paint(point,normal,normal)[0]:
        corrected += 1
    return color
with patch.object(body,"_paint",sample):
    body._surfaces.__wrapped__()
assert corrected > 100
`);
});

it("clears the rear tyre cylinder and both footboard walls", async () => {
  await checkBody(`
for (assembly,material), cubes in body._surfaces().items():
    for c in cubes:
        extent = [sum(abs(v[k])*s/2 for v,s in zip(c.basis,c.size)) for k in range(3)]
        x = abs(c.center[0])
        if x-extent[0] < body.D.TYRE_HALF_WIDTH:
            dy = max(0,abs(c.center[1]-body.D.AXLE_Y)-extent[1])
            dz = max(0,abs(c.center[2]-body.D.REAR_AXLE_Z)-extent[2])
            assert math.hypot(dy,dz) >= .96*body.D.TYRE_RADIUS
        if assembly == "body_floor" and c.tex is None:
            assert x-extent[0] > 2.2
`);
});

it("rasters the cowl tip caps at exterior density and caps hidden surfaces at four texels per pixel", async () => {
  await checkBody(`
seen = set()
tail = []
tip_caps = defaultdict(int)
def inspect(build):
    def run(groups, panel, skin):
        def measured(name, emit, *args, **opts):
            counts = {k:len(cs) for k,cs in groups.items()}
            emit(*args, **opts)
            if name:
                seen.add(name)
                for key,cs in groups.items():
                    for c in cs[counts.get(key,0):]:
                        assert c.tex.w <= 4*c.size[0] and c.tex.h <= 4*c.size[1], name
        def sheet(points, assembly, density, normal, *args, **opts):
            name = None
            if opts.get("mask"): name = "inner cowl"
            elif opts.get("thickness") == body.D.BODY_SADDLE_THICKNESS: name = "saddle"
            elif assembly == "body_floor" and abs(normal[2]) == 1: name = "floor cap"
            elif normal == (0,-1,0): name = "tail underside" if assembly == "body_tail" else "cowl return"
            if name == "tail underside":
                tail.append(sorted({q[2] for q in points}))
            if assembly == "body_cowl" and abs(normal[2]) == 1:
                assert density == 6
                painted = groups[assembly,body.atlas.Material.PAINT]
                before = len(painted)
                panel(points,assembly,density,normal,*args,**opts)
                tip_caps[math.copysign(1,points[0][0]),normal[2]] += len(painted)-before
                return
            measured(name,panel,points,assembly,density,normal,*args,**opts)
        def strip(rows, assembly, outside, **opts):
            rows = list(rows)
            name = None
            if outside(*rows[:2],0) == (0,-1,0):
                name = "floor underside" if assembly == "body_floor" else "cowl return"
            measured(name,skin,rows,assembly,outside,**opts)
        build(groups,sheet,strip)
    return run
with patch.object(body,"_floor",inspect(body._floor)), patch.object(body,"_shell",inspect(body._shell)):
    body._surfaces.__wrapped__()
assert sorted(tip_caps.values()) == [1,1,2,2]
tail.sort()
assert math.isclose(tail[-1][1],body.D.REAR_AXLE_Z-body.D.TYRE_RADIUS)
assert .8 < tail[0][0] < 1 and all(a[1] == b[0] for a,b in zip(tail,tail[1:]))
assert seen == {"floor underside","cowl return","inner cowl","saddle","floor cap","tail underside"}
`);
});
