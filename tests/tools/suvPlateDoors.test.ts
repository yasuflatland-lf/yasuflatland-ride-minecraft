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
from suv_plate_model import SuvKit, _forward_depth, build_car
kit = SuvKit().area("doors")
doors.build(kit)
cubes, tags = kit.cubes, kit.tags
`;

it("matches the frozen doors including texture data and pass metadata", async () => {
  const hashes = JSON.parse(
    await worker.run(
      doors +
        `
generated = plate_kit.to_json(cubes)["cubes"]
# Restore the prototype's reversed depth and texture U on the right doors
# for the frozen comparison. Pin the exported source frame independently.
mirrored = {50, 60, 62, 64, 65, 66, 67, 74, 85, 87, 89}
records = plate_kit.to_json([_forward_depth(c) if i in mirrored else c for i,c in enumerate(cubes)])["cubes"]
metadata = [dict(area=t.area, region=t.region, density=t.density, **{"pass":t.pass_}) for t in tags]
folder = Path("spike/suv-plates/frozen-doors")
if folder.exists():
    raw = (folder / "cubes.json").read_bytes()
    assert hashlib.sha256(raw).hexdigest() == "a3b73c0c6b6e7c38f3b015116d6a4e5a0f67e45a27f0bf592ec7141b3561ff9b"
    source = json.loads(raw)["cubes"]
    labels = json.loads((folder / "tags.json").read_text())
    assert len(source) == len(labels)
    assert list(zip(records, metadata)) == [(c,t) for c,t in zip(source, labels) if t["area"] == "doors"]
# CI has no private spike checkout.
def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",",":")).encode()).hexdigest()
print(json.dumps([len(records), len(metadata), digest(generated), digest(records), digest(metadata)]))
`,
    ),
  );
  expect(hashes).toEqual([
    90,
    90,
    "83daae80698fe506608abf97af0e1991c1ad902af792104d173b8e80b60deffe",
    "b88ea929598d8bdfdc53c177ea77d4bff7faccba6155daa553e38e2930385e85",
    "c08bfa588395ee756c2dc43db7f852c3eb60b744c69b473938236815328ce04d",
  ]);
});

it("registers each assembly and exports one double-sided pane per door", async () => {
  await worker.run(
    doors +
      `
assert doors.ALLOCATION == 120
assert doors.ASSEMBLIES == dict(doors_fl=15, doors_rl=18, doors_fr=14, doors_rr=17)
grouped = [export.plate_export.source_cube(c)._replace(group=t.assembly) for c,t in zip(cubes,tags)]
export.passes.check_assemblies(grouped, doors.ASSEMBLIES, frame=export.FRAME)
assert Counter(c.group for c in cubes) == dict(door_fl=23, door_fr=23, door_rl=22, door_rr=22)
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

car, labels = build_car()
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
