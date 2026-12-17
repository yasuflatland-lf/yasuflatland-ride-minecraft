import { afterAll, expect, it } from "vitest";
import { DOOR_BY_SEAT } from "../../src/domain/vehicle/kinds/suv/entity";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

const doors = `
import hashlib, json, math, sys
from collections import Counter
from pathlib import Path
sys.path.insert(0, "tools")
import plate_kit
from plate_kit import add, cross, dot, length, sub
import suv_plate_doors as doors
import suv_plate_export as export
from suv_plate_dims import CUSHION_Y, DOOR_BELT, DOOR_OUTLINES, DOOR_PIVOTS, DOOR_SKIN_X, SEAT_PIVOTS, glass_x
from suv_plate_door import on_glass_plane
from suv_plate_model import SuvKit, _forward_depth, build_car
kit = SuvKit().area("doors")
doors.build(kit)
cubes, tags = kit.cubes, kit.tags

def on_door(bone, points):
    points = on_glass_plane(points)
    return list(map(plate_kit.mirror_x, points)) if bone.endswith("r") else points
`;

it("pins the doors including texture data and pass metadata", async () => {
  const hashes = JSON.parse(
    await worker.run(
      doors +
        `
generated = plate_kit.to_json(cubes)["cubes"]
# Restore the prototype's reversed depth and texture U on the right doors
# for comparison. Pin the exported source frame independently.
mirrored = {54, 66, 68, 70, 71, 72, 73, 80, 93, 95, 97}
records = plate_kit.to_json([_forward_depth(c) if i in mirrored else c for i,c in enumerate(cubes)])["cubes"]
metadata = [dict(area=t.area, region=t.region, density=t.density, **{"pass":t.pass_}) for t in tags]
def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",",":")).encode()).hexdigest()
print(json.dumps([len(records), len(metadata), digest(generated), digest(records), digest(metadata)]))
`,
    ),
  );
  expect(hashes).toEqual([
    98,
    98,
    "1dccaf8732140d1b543d9c185f80d929951676f8b31693785cf0758e1ebed85e",
    "5b5e467185ef240c742266ec31873dcea40ed9d3c478afbd81bb2137a1e07fff",
    "d660b6dacb0e778062c29dd0ad67527b9857b5b719ea5ee2534fb57a7519e449",
  ]);
});

it("registers each assembly and exports one double-sided pane per door", async () => {
  await worker.run(
    doors +
      `
assert doors.ALLOCATION == 120
assert doors.ASSEMBLIES == dict(doors_fl=17, doors_rl=20, doors_fr=16, doors_rr=19)
grouped = [export.plate_export.source_cube(c)._replace(group=t.assembly) for c,t in zip(cubes,tags)]
export.passes.check_assemblies(grouped, doors.ASSEMBLIES, frame=export.FRAME)
assert Counter(c.group for c in cubes) == dict(door_fl=25, door_fr=25, door_rl=24, door_rr=24)
assert Counter(c.group for c,t in zip(cubes,tags) if t.pass_ == "glass") == Counter(DOOR_PIVOTS.keys())
glass = export.build(cubes, tags, "geometry.test").glass
for bone in glass.geometry["minecraft:geometry"][0]["bones"]:
    name = bone["name"]
    if name in DOOR_PIVOTS:
        assert tuple(bone["pivot"]) == plate_kit.mirror_x(DOOR_PIVOTS[name])
        pane, = bone["cubes"]
        assert set(pane["uv"]) == {"north", "south"}
    else:
        assert not bone["cubes"]
`,
  );
});

it("keeps opaque frames and seals on each door and covers the taper", async () => {
  await worker.run(
    doors +
      `
from suv_plate_dims import DOOR_PANES
from plate_kit import mul
for bone in DOOR_PIVOTS:
    rear = bone.startswith("door_r")
    pane = on_door(bone, DOOR_PANES[rear])
    bars = [(c,t) for c,t in zip(cubes,tags) if c.group == bone and
            (".frame." in t.region or ".seal." in t.region)]
    assert len(bars) == 10
    normal = plate_kit.norm(cross(sub(pane[1],pane[0]), sub(pane[3],pane[0])))
    for c,t in bars:
        assert t.assembly == "doors_" + bone[-2:]
        assert set(c.tex.rgba[3::4]) == {255}
        assert t.pass_ == ("fixed" if ".seal." in t.region else "paint")
        i = int(t.region.split(".")[3])
        a,b = pane[i], pane[(i+1)%4]
        outward = plate_kit.norm(cross(sub(b,a),normal))
        if ".frame." in t.region:
            edge = dot(sub(c.center,a),outward) - abs(dot(c.basis[1],outward))*c.size[1]/2
            spread = abs(dot(c.basis[0],outward))*c.size[0]/2
            assert edge - spread > -0.20
            farthest = edge + spread
            if rear and i in (0,2) and not t.region.endswith(".inner"):
                inner, = [bar for bar,tag in bars if tag.region == t.region + ".inner"]
                assert dot(sub(inner.center,a),outward) + inner.size[1]/2 > farthest
            else:
                assert farthest < 0.08

    opening = DOOR_OUTLINES[bone]
    z,top = opening[3 if rear else 2]
    outer = on_door(bone, [(opening[0][0], DOOR_BELT), opening[-1 if rear else -2],
                           (z,top), (z,DOOR_BELT)])
    if not rear:
        for c,tag in bars:
            if ".frame." not in tag.region:
                continue
            for u in (-0.5, 0.5):
                for v in (-0.5, 0.5):
                    corner = add(c.center, add(mul(c.basis[0], u*c.size[0]), mul(c.basis[1], v*c.size[1])))
                    _,y,z = corner
                    if not plate_kit.in_poly(z,y,opening):
                        gap = min(plate_kit.seg_dist(z,y,a,opening[i-1]) for i,a in enumerate(opening))
                        assert gap <= 0.1, (bone,tag.region,corner,gap)
    def mix(a,b,t):
        return add(mul(a,1-t),mul(b,t))
    def inside(c,p):
        return all(abs(dot(sub(p,c.center),axis)) <= size/2 + 1e-8
                   for axis,size in zip(c.basis[:2],c.size))
    for i in range(4):
        for step in range(65):
            start = mix(outer[i-1],outer[i],step/64)
            end = mix(pane[i-1],pane[i],step/64)
            for row in range(17):
                point = mix(start,end,row/16)
                assert any(inside(c,point) for c,t in bars), (bone,point)
`,
  );
});

it("rejects a taper that would put the second painted bar outside the door", async () => {
  await worker.run(
    doors +
      `
from suv_plate_door import window
outer = on_glass_plane([(0,27), (0,38), (15,38), (15,27)])
pane = on_glass_plane([(1,28), (4,37), (14,37), (14,28)])
try:
    window(kit, "doors.rear.", outer, pane, True)
except ValueError as error:
    assert "frame.0.inner would cross the outline" in str(error)
else:
    raise AssertionError("Impossible taper accepted")
`,
  );
});

it("bounds every rubber texel and fills the mitred band through all four corners", async () => {
  await worker.run(
    doors +
      `
from plate_kit import mul, norm
from suv_plate_dims import DOOR_PANES
for bone in DOOR_PIVOTS:
    pane = on_door(bone, DOOR_PANES[bone.startswith("door_r")])
    normal = norm(cross(sub(pane[1],pane[0]), sub(pane[3],pane[0])))
    normals = [norm(cross(sub(pane[(i+1)%4],a),normal)) for i,a in enumerate(pane)]
    seals = [c for c,t in zip(cubes,tags) if c.group == bone and ".seal." in t.region]
    for c in seals:
        w,h,rgba = c.tex
        assert set(rgba[3::4]) == {255}
        for x in range(w+1):
            for y in range(h+1):
                p = add(c.center, add(mul(c.basis[0], (x/w-0.5)*c.size[0]),
                                      mul(c.basis[1], (y/h-0.5)*c.size[1])))
                offset = max(dot(sub(p,a),n) for a,n in zip(pane,normals))
                assert -0.22-1e-8 <= offset <= 0.10+1e-8, (bone,p,offset)

    # Intersect adjoining offset lines independently of the bar lengths.
    def mitre(i,d):
        n,m = normals[i-1],normals[i]
        return add(pane[i],mul(add(n,m),d/(1+dot(n,m))))
    def covered(c,p):
        delta = sub(p,c.center)
        return (abs(dot(delta,c.basis[2])) < 1e-8 and
                abs(dot(delta,c.basis[0])) <= c.size[0]/2+1e-8 and
                abs(dot(delta,c.basis[1])) <= c.size[1]/2+1e-8)
    for row in range(49):
        d = -0.18 + row*0.005
        for i in range(4):
            a,b = mitre(i-1,d),mitre(i,d)
            steps = math.ceil(length(sub(b,a))*50)
            for k in range(steps+1):
                p = add(a,mul(sub(b,a),k/steps))
                assert any(covered(c,p) for c in seals), (bone,p,d)
`,
  );
});

it("covers the full window above each belt with visible texels on that door", async () => {
  await worker.run(
    doors +
      `
def visible(c, point):
    delta = sub(point, c.center)
    if abs(dot(delta,c.basis[2])) > 0.1:
        return False
    w,h,rgba = c.tex
    u,v = [dot(delta,axis)/size + 0.5 for axis,size in zip(c.basis[:2],c.size)]
    if not (-1e-8 <= u <= 1+1e-8 and -1e-8 <= v <= 1+1e-8):
        return False
    i,j = min(int(u*w),w-1), min(int(v*h),h-1)
    return rgba[4*(j*w+i)+3] > 0

for bone, opening in DOOR_OUTLINES.items():
    sign = 1 if bone.endswith("l") else -1
    rear = bone.startswith("door_r")
    plates = [c for c,t in zip(cubes,tags) if c.group == bone and
              (t.pass_ == "glass" or ".seal." in t.region or ".frame." in t.region)]
    plates.reverse()
    left = opening[0][0]
    front, shoulder = opening[-1 if rear else -2]
    right, top = opening[3 if rear else 2]
    for row in range(221):
        t = row/220
        start = left + t*(front-left)
        for column in range(411):
            u = column/410
            y = DOOR_BELT + t*(shoulder + u*(top-shoulder) - DOOR_BELT)
            point = (sign*glass_x(y), y, start + u*(right-start))
            assert any(visible(c,point) for c in plates), (bone,point)
`,
  );
});

it("covers each opening within 0.1 px including alpha-cut edges", async () => {
  await worker.run(
    doors +
      `
# Measure distance to a visible texel rectangle, including the diagonal return
# where the skin's transparent staircase can expose the edge plate.
def covers(c, p):
    w, h, rgba = c.tex
    offset = sub(p,c.center)
    depth = dot(offset,c.basis[2])
    if abs(depth) > 0.1:
        return False
    u,v = [(dot(offset,axis)/size + 0.5)*n for axis,size,n in zip(c.basis,c.size,(w,h))]
    for i in range(max(0,int(u)-1),min(w,int(u)+2)):
        for j in range(max(0,int(v)-1),min(h,int(v)+2)):
            if not rgba[4*(j*w+i)+3]:
                continue
            du = max(0,abs(i+0.5-u)-0.5)*c.size[0]/w
            dv = max(0,abs(j+0.5-v)-0.5)*c.size[1]/h
            if math.hypot(du,dv,depth) <= 0.1:
                return True
    return False

for bone, opening in DOOR_OUTLINES.items():
    sign = 1 if bone.endswith("l") else -1
    plates = [c for c,t in zip(cubes,tags) if c.group == bone and
              (".edge." in t.region or t.region.endswith(".skin") or ".frame." in t.region)]
    assert DOOR_PIVOTS[bone] == (-18*sign, 0, opening[0][0])
    for i,(z,y) in enumerate(opening):
        end_z,end_y = opening[i-1]
        steps = math.ceil(math.hypot(end_z-z,end_y-y)*20)
        for j in range(steps+1):
            height = y + (end_y-y)*j/steps
            x = DOOR_SKIN_X if height < DOOR_BELT else glass_x(height)
            point = (sign*x, height, z + (end_z-z)*j/steps)
            assert any(covers(c,point) for c in plates), (bone,point)
`,
  );
});

it("places each seat beside the door its command opens", async () => {
  const names = JSON.parse(
    await worker.run(
      doors +
        `
from plate_kit import in_poly
names = []
for i in range(4):
    x,_,z = SEAT_PIVOTS[f"seat_{i}"]
    y = CUSHION_Y + 4
    name, = [b for b,p in DOOR_PIVOTS.items() if x*p[0] > 0 and in_poly(z,y,DOOR_OUTLINES[b])]
    names.append(name)
print(json.dumps(names))
`,
    ),
  );
  expect(names).toEqual(DOOR_BY_SEAT);
});

it("opens outward by 70 degrees without entering another door or a new body plate", async () => {
  await worker.run(
    doors +
      `
animations = json.loads(Path("packs/yasu_ride_rp/animations/yasu_ride/suv.anim.json").read_text())["animations"]
def rotate(c, angle):
    pivot = DOOR_PIVOTS[c.group]
    s, co = math.sin(math.radians(angle)), math.cos(math.radians(angle))
    def turn(p):
        x,y,z = p
        return (co*x-s*z, y, s*x+co*z)
    return c._replace(center=add(pivot,turn(sub(c.center,pivot))), basis=tuple(map(turn,c.basis)))

# Separating axes for oriented boxes conservatively include transparent corners.
def radius(c, axis):
    return sum(abs(dot(v,axis))*w for v,w in zip(c.basis,c.size))/2

def overlaps(a,b):
    delta = sub(a.center,b.center)
    axes = (*a.basis, *b.basis, *(cross(x,y) for x in a.basis for y in b.basis))
    for axis in axes:
        if length(axis) > 1e-8 and abs(dot(delta,axis)) >= radius(a,axis)+radius(b,axis)-1e-7:
            return False
    return True

car, labels = build_car(textures=False)
obstacles = [(c,t) for c,t in zip(car,labels) if t.area in ("doors","body")]
for bone in DOOR_PIVOTS:
    angle = 70 if bone.endswith("l") else -70
    animation = animations["animation.yasu_ride.suv."+bone]
    assert animation["bones"] == {bone: {"rotation": {
        "0.0":[0,0,0], "0.3":[0,angle,0], "0.8":[0,angle,0], "1.2":[0,0,0]}}}
    for c,t in zip(cubes,tags):
        if c.group != bone:
            continue
        poses = [rotate(c,angle*i/14) for i in range(1,15)]
        for other,label in obstacles:
            if other.group == bone:
                continue
            if abs(c.center[1]-other.center[1]) >= radius(c,(0,1,0))+radius(other,(0,1,0)):
                continue
            if label.area == "doors":
                assert not any(overlaps(p,other) for p in poses), (bone,t.region,label.region)
            # The hinge and floor already meet the door when closed.
            elif overlaps(poses[-1],other):
                assert overlaps(c,other), (bone,t.region,label.region)
`,
  );
});
