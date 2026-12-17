import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

it("matches the pinned forms, tags, pass assignments and assembly counts", async () => {
  const hashes = await worker.run(`
import hashlib, json, sys
from collections import Counter
sys.path.insert(0, "tools")
import suv_plate_forms as forms
import suv_plate_dims as d
from suv_plate_model import SuvKit, _forward_depth
from plate_kit import to_json

kit = SuvKit().area("forms")
forms.build(kit)
generated = to_json(kit.cubes)["cubes"]
# Restore the prototype's reversed depth and texture U for the five right-hand
# mounts that now mirror across local X. Pin both frames independently.
mirrored = {49, 51, 64, 66, 81}
records = to_json([_forward_depth(c) if i in mirrored else c for i,c in enumerate(kit.cubes)])["cubes"]
tags = [dict(area=t.area, region=t.region, density=t.density, **{"pass":t.pass_}) for t in kit.tags]
assert len(records) == len(tags) == 96 <= forms.ALLOCATION
assert forms.ASSEMBLIES == dict(forms_arms=10, forms_discs=18, forms_sub_arms=10,
                                forms_props=4, forms_seals=18, forms_hatch=0)
assert Counter(t.assembly for t in kit.tags) == dict(forms_arms=24, forms_discs=36,
    forms_sub_arms=12, forms_props=4, forms_seals=19, forms_hatch=1)
for c,t in zip(kit.cubes,kit.tags):
    if c.group.startswith("glow_"):
        assert t.pass_ == "lit" and all(a == 255 for a in c.tex.rgba[3::4])
        z = d.WHEEL_CENTRES["wheel_"+c.group[-2:]][2]
        for x in (-1,1):
            for w in (-1,1):
                dx = abs(c.center[0]) - d.FLIGHT_SPAN + x*c.size[0]/2
                dz = c.center[2] - z + w*c.size[1]/2
                assert dx*dx + dz*dz <= d.DISC_RADIUS**2 + 1e-10
    else:
        assert t.pass_ == "fixed"
def digest(data):
    return hashlib.sha256(json.dumps(data,sort_keys=True,separators=(",",":")).encode()).hexdigest()
print(json.dumps([digest(generated),digest(records),digest(tags)]))
`);
  expect(JSON.parse(hashes)).toEqual([
    "e4374be5e8426d51ed8af8346fa84f8dd31e446362552ea2ee5ad3bd3fcbd5fc",
    "f5aa79c75c54af2ab8e70038fdcd4e9aae6640b638d02e11836701577acb4fc5",
    "305f39fe1955ff9bd1c848503e28b4c0a3e874d3621e9317f6f5141b66b3141d",
  ]);
});

it("changes only the flight arm and glow cubes when the flight span shrinks", async () => {
  const changedGroups = await worker.run(`
import json, sys
from collections import defaultdict
from unittest.mock import patch
sys.path.insert(0, "tools")
import suv_plate_dims as d
import suv_plate_forms as forms
from suv_plate_model import SuvKit
from plate_kit import to_json

def form_groups():
    kit = SuvKit().area("forms")
    forms.build(kit)
    groups = defaultdict(list)
    for cube in to_json(kit.cubes)["cubes"]:
        groups[cube["group"]].append(cube)
    return groups

with patch.object(d, "FLIGHT_SPAN", 32.4):
    original = form_groups()
with patch.object(d, "FLIGHT_SPAN", 24.65):
    shortened = form_groups()
print(json.dumps(sorted(group for group in original.keys() | shortened.keys()
                        if original.get(group) != shortened.get(group))))
`);
  expect(JSON.parse(changedGroups)).toEqual([
    "arm_fl",
    "arm_fr",
    "arm_rl",
    "arm_rr",
    "glow_fl",
    "glow_fr",
    "glow_rl",
    "glow_rr",
  ]);
});

const setup = `
import json, math, sys
from pathlib import Path
sys.path.insert(0, "tools")
import suv_plate_dims as d
from render_preview import cube_faces, game_turn, apply_bone_motion
rp = Path("packs/yasu_ride_rp")
def bones(suffix):
    doc = json.loads((rp / f"models/entity/yasu_ride/suv{suffix}.geo.json").read_text())
    return {b["name"]: b for b in doc["minecraft:geometry"][0]["bones"]}
fixed, lit = bones(""), bones("_lit")
clips = json.loads((rp / "animations/yasu_ride/suv.anim.json").read_text())["animations"]
def pose(name):
    return clips["animation.yasu_ride.suv." + name]["bones"]
def points(bone, channels):
    rotation = [v if isinstance(v, (int,float)) else 0 for v in channels.get("rotation", [0]*3)]
    for cube in bone["cubes"]:
        turned = dict(cube, rotation=game_turn(cube.get("rotation", [0]*3)))
        for face,quad in cube_faces(turned):
            yield from apply_bone_motion(quad, bone["pivot"], game_turn(rotation), channels.get("position"))
`;

it("preserves the template except for form offsets and mirrored flight position keys", async () => {
  await worker.run(`${setup}
template = json.loads(Path("tools/templates/suv.anim.json").read_text())["animations"]
assert clips.keys() == template.keys()
for full, clip in template.items():
    name = full.split(".")[-1]
    if "bones" not in clip:
        continue
    actual = pose(name)
    for bone, channels in clip["bones"].items():
        if "position" not in channels:
            continue
        side = 1 if bone.endswith("l") else -1
        moved = [side*7.75,-3.62,0] if name.startswith("wheels_") else [side*15.5,0,15.25]
        keys = channels["position"]
        channels["position"] = moved if isinstance(keys,list) else {
            time: moved if any(value) else value for time,value in keys.items()}
        if name in ("wheels_deploy", "wheels_retract"):
            mid = "0.25" if name == "wheels_deploy" else "0.75"
            channels["position"][mid] = [side*3.875,-0.905,0]
            assert list(actual[bone]["position"]) == ["0.0", mid, "1.0"], name
    assert actual == clip["bones"], name
`);
});

it("clears the lit discs with all four folded wheels and centres the hover locators", async () => {
  await worker.run(`${setup}
for name in d.WHEEL_CENTRES:
    corner = name[-2:]
    wheel = fixed[name]
    fold = pose("wheels_folded")[name]
    tyre = list(points(wheel, fold))
    glow = lit["glow_" + corner]
    assert len(glow["cubes"]) == 9 and not fixed[glow["name"]]["cubes"]
    centre = [a+b for a,b in zip(wheel["pivot"],fold["position"])]
    x,y,z = glow["locators"]["hover_" + corner]
    assert math.hypot(x-centre[0], z-centre[2]) <= 0.1 and y < centre[1]
    disc = list(points(glow, {}))
    # atlas_passes rounds origins and dimensions independently to three decimals.
    assert max(math.hypot(a-x,c-z) for a,b,c in disc) <= d.DISC_RADIUS + 0.001
    assert min(p[1] for p in tyre) > max(p[1] for p in disc)
    arm = "arm_" + corner
    a,b,c = d.ARM_ROOTS[arm]
    assert fixed[arm]["pivot"] == [-a,b,c]
`);
});

it("turns both propellers behind the bumper and outboard of the shell", async () => {
  await worker.run(`${setup}
submerged = pose("submerged")
for arm,(a,b,c) in d.SUB_ARM_ROOTS.items():
    assert fixed[arm]["pivot"] == [-a,b,c]
    prop = "prop_" + arm[-2:]
    assert submerged[prop]["position"] == submerged["wheel_" + arm[-2:]]["position"]
    blades = list(points(fixed[prop], submerged[prop]))
    assert min(z for x,y,z in blades) > d.BUMPER_Z
    assert min(abs(x) for x,y,z in blades) > max(abs(x) for x,y,z in points(fixed["body"], {}))
assert len(fixed["windows_sealed"]["cubes"]) == 19
assert len(fixed["rear_glass"]["cubes"]) == 1
# Compare the actual pane planes, including rear doors as they become available.
from suv_plate_model import build_car
from plate_kit import dot, sub
items = list(zip(*build_car(textures=False)))
seals = [c for c,t in items if c.group == "windows_sealed"]
for pane,tag in items:
    if tag.pass_ == "glass":
        seal = min(seals, key=lambda s: math.dist(s.center, pane.center))
        assert abs(dot(sub(seal.center, pane.center), pane.basis[2])) >= 0.05, tag
`);
});

it("covers every projected window opening with opaque underwater plates", async () => {
  await worker.run(`${setup}
from plate_kit import add, cross, dot, mirror_x, mul, norm, sub
from suv_plate_model import SuvKit
import suv_plate_forms as forms
kit = SuvKit().area("forms")
forms.build(kit)
seals = [c for c in kit.cubes if c.group == "windows_sealed"]
for seal, tag in zip(kit.cubes, kit.tags):
    if seal.group != "windows_sealed":
        continue
    w,h,rgba = seal.tex
    if tag.region not in ("forms.front.rake", "forms.screen.left", "forms.screen.right"):
        assert set(rgba[3::4]) == {255}
        continue
    assert set(rgba[3::4]) == {0,255}
    screen = tag.region.startswith("forms.screen.")
    outline = d.SCREEN_SEAL if screen else d.SIDE_SEALS["front"]
    bottom = outline[0][1] - (0.2 if screen else 0.1)
    top = outline[2][1]
    # Check the full extent of every opaque texel, including the cut ends.
    dy = [axis[1]*size/n for axis,size,n in zip(seal.basis,seal.size,(w,h))]
    radius = sum(map(abs,dy))/2
    for j in range(h):
        for i in range(w):
            if rgba[4*(j*w+i)+3]:
                y = seal.center[1] + (i+0.5-w/2)*dy[0] + (j+0.5-h/2)*dy[1]
                assert bottom-1e-8 <= y-radius and y+radius <= top+1e-8, (tag,y)

def mix(a, b, t):
    return add(mul(a, 1-t), mul(b, t))

def check(opening):
    a,b,c,d = opening
    normal = norm(cross(sub(b,a), sub(d,a)))
    parallel = [s for s in seals if abs(dot(normal, s.basis[2])) > 0.999999]
    # Projection along the normal preserves both in-plane coordinates.
    def covered(point):
        for seal in parallel:
            delta = sub(point, seal.center)
            if all(abs(dot(delta, axis)) <= span/2 + 1e-8
                   for axis,span in zip(seal.basis[:2], seal.size)):
                w,h,rgba = seal.tex
                u,v = [dot(delta,axis)/size + 0.5 for axis,size in zip(seal.basis[:2],seal.size)]
                if rgba[4*(min(int(v*h),h-1)*w + min(int(u*w),w-1))+3] == 255:
                    return True
        return False
    for i in range(65):
        start, end = mix(a,b,i/64), mix(d,c,i/64)
        for j in range(65):
            point = mix(start,end,j/64)
            assert covered(point), point

for name, points in d.SIDE_SEALS.items():
    if name == "front":
        (z0,y0),(z1,y1) = d.DOOR_PANES[0][:2]
        points = [(z0 + (y-y0)*(z1-z0)/(y1-y0) - 0.1 if i in (0,3) else z, y)
                  for i,(z,y) in enumerate(points)]
    pane = [(d.glass_x(y) + d.SEAL_INSET, y, z) for z,y in points]
    check(pane)
    check(list(map(mirror_x, pane)))
for points in (*d.DOOR_PANES, d.SIDE_SEALS["quarter"]):
    inset = 0.14 if points == d.SIDE_SEALS["quarter"] else 0
    pane = [(d.glass_x(y) + inset, y, z) for z,y in points]
    check(pane)
    check(list(map(mirror_x, pane)))
check([(x, y, d.screen_z(y) + d.SCREEN_INSET) for x,y in d.SCREEN_SEAL])
check([(x, y, d.screen_z(y) + 0.14) for x,y in d.SCREEN_APERTURE])
`);
});

it("renders the emissive atlas rings and hides the discs on the road", async () => {
  await worker.run(`${setup}
import render_preview as preview
from render_preview import suv_pose
model = preview.Model((preview.load_suv_model(Path("packs/yasu_ride_rp")).layers[-1],))
flight = preview.build_flight_pose({"animations": clips}, "animation.yasu_ride.suv.wheels_folded",
                                   lift=preview.SUV_FLIGHT_LIFT)
view = preview.POSES["suv-flying-headlights.png"]
flying, _ = suv_pose(model, view, flight, {})
assert {rgb for _,rgb,group in flying if group=="disc"} == {
    (217,248,255), (99,201,255), (41,121,238), (147,230,255)}
dark, _ = suv_pose(model, dict(view,lamps=False), flight, {})
assert dark and all(group=="disc" for _,rgb,group in dark)
road, _ = suv_pose(model, dict(view,hover=False), None, {})
assert road and all(group=="lamp" for _,rgb,group in road)
`);
});
