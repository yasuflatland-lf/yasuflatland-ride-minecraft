import { it } from "vitest";
import { runWithScooterBuild } from "./helpers/scooterGeo";

const rear = `
r = load_tool("scooter_rear")
t = load_tool("cube_tilt")
bones = lambda geo: {b["name"]: b for b in geo["minecraft:geometry"][0]["bones"]}
`;

it("keeps the assembled rear within half a pixel of the pilot model's per-bone bounds", async () => {
  await runWithScooterBuild(`${rear}
import json
g = load_tool("gen_scooter")
area = r.build()
assert set(area) == {"body", "tail_lights"}
assert sum(map(len, area.values())) <= r.ALLOCATION == 200
assert {name:len(cubes) for name,cubes in area.assemblies.items()} == r.ASSEMBLIES
assert all(name.startswith("rear_") for name in r.ASSEMBLIES)
source = {b["name"]: b for b in json.load(open(".cache/generated/scooter_source.geo.json"))["bones"]}
# Y/Z bounds and tail light bounds are rotated source bounds at 410cfbfab.
# The saddle width uses the baseline silhouette. Its old transparent masks
# extended the cube corners well past the leather.
old = {
    "body": ((-2.32, 5.79873, 1.16547), (2.32, 16.17487, 18.40061)),
    "tail_lights": ((-1.02075, 9.38297, 15.93178), (1.02075, 11.10596, 17.35016)),
}
for name, cubes in area.items():
    first = sum(len(load_tool("scooter_"+other).build().get(name, []))
                for other in g.AREA_ORDER[:g.AREA_ORDER.index("rear")])
    points = [p for cube in source[name]["cubes"][first:first+len(cubes)] for p in t.corners(cube)]
    for extreme, baseline in zip((min,max),old[name]):
        for axis, expected in zip(zip(*points),baseline):
            assert abs(extreme(axis)-expected) <= .5, (name,extreme(axis),expected)
`);
}, 90_000);

it("emits every submitted rear polygon with an outward-facing normal", async () => {
  await runWithScooterBuild(`${rear}
from unittest.mock import patch
from plate_kit import dot, mul, sub
import math

flat = r.plates.Kit.flat
emitted = []
def check(model, points, *args, **options):
    start = len(model.cubes)
    flat(model, points, *args, **options)
    assert len(model.cubes) == start+1, ("Dropped rear polygon", points)
    emitted.append((model, points, model.cubes[-1].basis[2]))

with patch.object(r.plates.Kit, "flat", check):
    seat = r._seat()
    drum, lower, red, dome, amber, cage, flanges = r._lamp()
    r._plate()

place = r._lamp_frame()
origin = place((0,0,0))
up = (0, math.cos(r.LAMP_TILT), math.sin(r.LAMP_TILT))
rearward = (0, -up[2], up[1])
seat_profile = sorted(r._seat_profile())
seat_axis = [(z, (top+bottom)/2-.15) for z,bottom,top,_ in seat_profile]
for model, points, normal in emitted:
    x,y,z = (sum(axis)/len(points) for axis in zip(*points))
    if model is seat:
        if max(p[2] for p in points)-min(p[2] for p in points) < 1e-6:
            outside = (0,0,1 if z > (seat_axis[0][0]+seat_axis[-1][0])/2 else -1)
        else:
            outside = (x,y-r.plates.lerp(seat_axis,z),0)
    elif model is flanges:
        outside = (x,0,0)
    else:
        delta = sub((x,y,z), origin)
        local_z = dot(delta,rearward)/r.LAMP_SCALE
        depths = [dot(sub(p,origin),rearward) for p in points]
        if max(depths)-min(depths) < 1e-6:
            midpoint = .015 if model is lower else .25 if model in (dome,amber) else .90
            outside = mul(rearward, 1 if local_z > midpoint else -1)
        else:
            cy = 0
            if model is lower:
                cy = r.plates.lerp([(z,cy) for _,_,z,cy in r.LAMP_LOWER],local_z)
            elif model in (dome,amber):
                cy = .925
            outside = sub(delta, sub(place((0,cy,local_z)),origin))
    assert dot(normal,outside) > 0, (points,normal,outside)
`);
}, 90_000);

it("joins the drum, shoe and dome and seats the plate backing inside the lower shell", async () => {
  await runWithScooterBuild(`${rear}
import math
from plate_kit import add, dot, mul, norm, sub

drum, lower, _, dome, amber, _, _ = r._lamp()
shoe, = (cube for cube in drum.cubes if cube.tex is None)
backing = r._plate()[1].cubes[0]
place = r._lamp_frame()
up = shoe.basis[1]

def hit(cube, point, direction, axis=2, sign=1):
    normal = mul(cube.basis[axis],sign)
    slope = dot(direction,normal)
    if abs(slope) < 1e-9:
        return None
    face = add(cube.center,mul(normal,cube.size[axis]/2))
    distance = dot(sub(face,point),normal)/slope
    delta = sub(add(point,mul(direction,distance)),face)
    coords = [dot(delta,cube.basis[i])/cube.size[i]+.5 for i in range(3) if i != axis]
    if any(not 0 <= q < 1 for q in coords):
        return None
    if cube.tex:
        u,v = (int(q*n) for q,n in zip(coords,(cube.tex.w,cube.tex.h)))
        if not cube.tex.rgba[4*(v*cube.tex.w+u)+3]:
            return None
    return distance

def crossings(cubes, point, direction):
    return [d for cube in cubes if (d := hit(cube,point,direction)) is not None]

for x in (-.30,0,.30):
    for z in (.02,.30,.55):
        point = place((x,0,z))
        top = max(crossings([c for c in drum.cubes if c.tex],point,up))
        assert top >= hit(shoe,point,up,1,-1), (x,z)

for x in (-.55,0,.55):
    top_midline = add(backing.center, add((x,0,0),mul(backing.basis[1],backing.size[1]/2)))
    hits = crossings(lower.cubes,top_midline,up)
    assert hits and min(hits) < 0 < max(hits), ("Plate backing misses lower shell",x)

# Rays from inside sample both ends and the collar, barrel and shoe joins in between.
shell = dome.cubes + amber.cubes
shoe_top = add(shoe.center,mul(up,shoe.size[1]/2))
for z in (-.12,.008,.012,.30,.64):
    point = place((0,1,z))
    for i in range(120):
        angle = math.tau*i/120
        direction = norm(sub(place((math.cos(angle),1+math.sin(angle),z)),place((0,1,z))))
        hits = crossings(shell,point,direction) + [
            d for axis in range(3) for sign in (-1,1)
            if (d := hit(shoe,point,direction,axis,sign)) is not None]
        assert any(d > 0 for d in hits), ("Open dome side",z,angle)
    centerline = place((0,0,z))
    seam = add(centerline,mul(up,dot(sub(shoe_top,centerline),up)+.002))
    hits = crossings(shell,seam,(1,0,0))
    assert hits and min(hits) < 0 < max(hits), ("Dome misses shoe",z)
for x,y in ((0,1),(-.22,1.10),(.22,1.10),(0,1.25)):
    hits = crossings(shell,place((x,y,.32)),shoe.basis[2])
    assert hits and min(hits) < 0 < max(hits), ("Open dome end",x,y)
`);
}, 90_000);

it("preserves the rider contact heights and closes the saddle over the stem", async () => {
  await runWithScooterBuild(`${rear}
import math
from plate_kit import add, dot, mul, sub
seat = r._seat().cubes
def heights(z):
    hits = []
    for cube in seat:
        ex,ey,n = cube.basis
        if abs(n[1]) < 1e-6:
            continue
        face = add(cube.center,mul(n,cube.size[2]/2))
        y = face[1] - dot(n,sub((0,face[1],z),face))/n[1]
        delta = sub((0,y,z),face)
        u = math.floor((dot(delta,ex)/cube.size[0]+.5)*cube.tex.w)
        v = math.floor((dot(delta,ey)/cube.size[1]+.5)*cube.tex.h)
        if 0 <= u < cube.tex.w and 0 <= v < cube.tex.h and cube.tex.rgba[(v*cube.tex.w+u)*4+3]:
            hits.append(y)
    return hits

# Interpolated from the baseline's crown vertices at the two seat pivots.
for name, pivot, original in (("seat_0",[0,10.5,3.5],15.52643), ("seat_1",[0,10.5,9.5],15.39668)):
    bone = bones(built.source_geometry)[name]
    assert bone["pivot"] == pivot and bone["parent"] == "body" and not bone["cubes"]
    assert abs(max(heights(pivot[2]))-original) < .02
stem = bones(built.source_geometry)["wheel_rear_stem"]
assert max(p[1] for c in stem["cubes"] for p in t.corners(c)) == r.dims.REAR_STEM_TOP
assert min(heights(stem["pivot"][2])) < r.dims.REAR_STEM_TOP
from pathlib import Path
texture = load_tool("render_preview").read_png(Path("packs/yasu_ride_rp/textures/entity/yasu_ride/scooter_fixed.png"))
colors = set()
for cube in bones(built.fixed.geometry)["body"]["cubes"]:
    for face in cube["uv"].values():
        if face.region.startswith("rear_leather_panel_"):
            u,v = face["uv"]
            w,h = face["uv_size"]
            for y in range(min(v,v+h), max(v,v+h)):
                colors.update(texture[y][min(u,u+w):max(u,u+w)])
assert (*r.atlas.LEATHER,255) in colors and (*r.atlas.LEATHER_SEAM,255) in colors
leather = bytes((*r.atlas.LEATHER,255))
seam = bytes((*r.atlas.LEATHER_SEAM,255))
bands = [cube.tex for cube in seat if seam in cube.tex.rgba]
assert len(bands) == 2*(len(r.SEAT_RING_PHOTO_X)-1)
for tile in bands:
    assert tile.rgba == leather*tile.w + seam*tile.w + leather*tile.w
`);
}, 90_000);

it("uses opaque amber dome and red main lens faces in both lamp passes", async () => {
  await runWithScooterBuild(`${rear}
from pathlib import Path
preview = load_tool("render_preview")
directory = Path("packs/yasu_ride_rp/textures/entity/yasu_ride")
for name, render_pass in (("fixed",built.fixed),("lit",built.lit)):
    texture = preview.read_png(directory / f"scooter_{name}.png")
    tail = bones(render_pass.geometry)["tail_lights"]
    assert tail["parent"] == "body" and tail["pivot"] == [0,0,0]
    assert 0 < len(tail["cubes"]) <= 20
    colors = {"lens_tail_glow": set(), "lens_amber": set()}
    for cube in tail["cubes"]:
        face, = cube["uv"].values()
        assert r.atlas.is_lit_region(face.region)
        region = face.region.rpartition("_panel_")[0]
        u,v = face["uv"]
        w,h = face["uv_size"]
        for y in range(min(v,v+h), max(v,v+h)):
            for x in range(min(u,u+w), max(u,u+w)):
                assert texture[y][x][3] == (0 if name == "lit" else 255), "Every lamp texel must use the emissive mask"
                colors[region].add(tuple(texture[y][x][:3]))
    assert colors["lens_amber"] == {r.atlas.AMBER_LENS}
    assert colors["lens_tail_glow"] and all(red > 3*green and red > 3*blue
                                          for red,green,blue in colors["lens_tail_glow"])
    if name == "fixed":
        for cube in bones(render_pass.geometry)["body"]["cubes"]:
            for face in cube["uv"].values():
                if not face.region.startswith(("rear_housing_", "rear_lower_", "rear_dome_",
                                               "rear_cage_", "rear_flange_")):
                    continue
                u,v = face["uv"]
                w,h = face["uv_size"]
                for y in range(min(v,v+h),max(v,v+h)):
                    for red,green,blue,alpha in texture[y][min(u,u+w):max(u,u+w)]:
                        red_glass = red > 2*green and red > 2*blue
                        amber_glass = red > 1.3*green and green > 2*blue
                        assert not alpha or not (red_glass or amber_glass), face.region
assert not r.atlas.is_lit_region("rear_cage_panel_0")
assert not r.atlas.is_lit_region("rear_housing_panel_0")
`);
}, 90_000);

it("projects the generated atlas as upright MDR over 39 when viewed from behind", async () => {
  await runWithScooterBuild(`${rear}
from pathlib import Path
geo,_,_ = built.fixed
preview = load_tool("render_preview")
texture = preview.read_png(Path("packs/yasu_ride_rp/textures/entity/yasu_ride/scooter_fixed.png"))
cube, = [c for c in bones(geo)["body"]["cubes"]
         if c["uv"].get("south") and c["uv"]["south"].region.startswith("rear_plate_text_panel_")]
# The same-width chrome backing meets the lettering plane from the inside.
source_body = bones(built.source_geometry)["body"]["cubes"]
backing, = [c for c in source_body
            if c["uv"].get("south") and c["uv"]["south"].region.startswith("rear_plate_mount_panel_")
            and c["size"][0] >= 3 and c["size"][1] >= 3]
face = cube["uv"]["south"]
assert list(map(abs,face["uv_size"])) == [128,140]
normal = t.apply_matrix(t.cube_matrix(cube["rotation"]),[0,0,1])
plane = r.plates.dot(normal,t.corners(cube)[7])
assert abs(max(r.plates.dot(normal,p) for p in t.corners(backing)) - (plane-.018)) < .002
assert normal[2] > .9
# Project the south face UV corners onto the rear viewer's screen (+model x is screen left).
corners = t.corners(cube)
screen = [(-corners[i][0],corners[i][1]) for i in (7,6,4,5)]
left = min(range(4), key=lambda i: screen[i][0]-screen[i][1])
right = max(range(4), key=lambda i: screen[i][0]+screen[i][1])
uvs = [(0,0),(1,0),(1,1),(0,1)]
assert uvs[left][1] == uvs[right][1] == 0
glyphs = {
    "M": ("10001","11011","10101","10101","10001","10001","10001"),
    "D": ("11110","10001","10001","10001","10001","10001","11110"),
    "R": ("11110","10001","10001","11110","10100","10010","10001"),
    "3": ("01110","10001","00001","00110","00001","10001","01110"),
    "9": ("01110","10001","10001","01111","00001","10001","01110"),
}
def sample(x,y):
    screen_u = .5 + x/cube["size"][0]
    screen_v = .5 - y/cube["size"][1]
    u = uvs[left][0] + screen_u*(uvs[right][0]-uvs[left][0])
    tx = int(face["uv"][0] + u*face["uv_size"][0])
    ty = int(face["uv"][1] + screen_v*face["uv_size"][1])
    return texture[ty][tx]

# Check every printed texel so a shortened stroke or a displaced bolt fails.
for v in range(140):
    for u in range(128):
        x = ((u+.5)/128-.5)*3
        y = (.5-(v+.5)/140)*3.3
        ink = min(u,127-u,v,139-v) < 5
        for line,top in (("MDR",18),("39",78)):
            left_px = (128-(len(line)*6-1)*6)//2
            index,within = divmod((u-left_px)//6,6)
            if top <= v < top+47 and 0 <= index < len(line) and within < 5:
                ink = glyphs[line[index]][(v-top)*7//47][within] == "1"
        expected = (29,60,107) if ink else (242,242,238)
        if abs(abs(x)-1.32) <= .065 and abs(abs(y)-1.47) <= .065:
            expected = r.CHROME
        assert sample(x,y) == (*expected,255), (u,v)
`);
}, 90_000);
