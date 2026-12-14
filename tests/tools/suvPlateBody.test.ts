import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

const body = `
import hashlib, itertools, json, math, sys
from pathlib import Path
sys.path.insert(0, "tools")
import plate_kit
import suv_plate_body as body
from plate_kit import add, mul, in_poly, seg_dist
from suv_plate_model import SuvKit, _forward_depth
kit = SuvKit().area("body")
body.build(kit)
cubes, tags = kit.cubes, kit.tags

def visible_centres(c):
    w, h, rgba = c.tex
    for j in range(h):
        for i in range(w):
            if rgba[4*(j*w+i)+3]:
                u = ((i+0.5)/w-0.5)*c.size[0]
                v = ((j+0.5)/h-0.5)*c.size[1]
                yield add(c.center, add(mul(c.basis[0], u), mul(c.basis[1], v)))
`;

it("matches the frozen body plates, texture bytes and tags", async () => {
  const hashes = JSON.parse(
    await worker.run(
      body +
        `
generated = plate_kit.to_json(cubes)["cubes"]
# The prototype mirrored these plates and boxes by reversing depth. Flipping
# X, Z and texture U again restores its frame for the original byte comparison.
mirrored = {192, 193, 249, 269, 274, 275, 278, 279, 281}
records = plate_kit.to_json([_forward_depth(c) if i in mirrored else c for i,c in enumerate(cubes)])["cubes"]
metadata = [dict(area=t.area, region=t.region, density=t.density, **{"pass":t.pass_}) for t in tags]
# The full prototype is private. CI pins the same loaded body records independently of other areas.
folder = Path("spike/suv-plates/frozen-forms")
if folder.exists():
    raw = (folder/"cubes.json").read_bytes()
    assert hashlib.sha256(raw).hexdigest() == "ac237cfa010ea9c465ebe529779790027a5fc84016fac6cdae7c1dc84c927346"
    source = json.loads(raw)["cubes"]
    labels = json.loads((folder/"tags.json").read_text())
    assert len(source) == len(labels)
    replaced = {"a", "screenFrame", "rubber", "wiper", "header"}
    def unchanged(rows):
        for c,t in rows:
            if t["area"] == "body" and t["region"].removeprefix("body.").split(".")[0] not in replaced:
                yield c,t
    assert list(unchanged(zip(records, metadata))) == list(unchanged(zip(source, labels)))
def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",",":")).encode()).hexdigest()
print(json.dumps([len(records), len(metadata), digest(generated), digest(records), digest(metadata)]))
`,
    ),
  );
  expect(hashes).toEqual([
    405,
    405,
    "3a4fc5a491932be796a9d667ffb2571d236893d273863c050516a12fb1534b90",
    "fd438dcdb79abf33f17f551adcbad77ce0e4cf59cb42613100b7be3d27955038",
    "415cc0fae66f1fb5dc7d79190e25fd9dbccbd4611fc0d3f87e8fc8c7dc3b145d",
  ]);
});

it("covers the windscreen frame with opaque texels and aligns the bars and blades", async () => {
  await worker.run(
    body +
      `
from plate_kit import cross, dot, norm, sub
from suv_plate_dims import SCREEN_APERTURE, glass_x, screen_z

def corner(y, sign):
    return (sign * glass_x(y), y, screen_z(y))

outer = [corner(26.8, 1), corner(26.8, -1), corner(37.9, -1), corner(37.9, 1)]
inner = [(x, y, screen_z(y)) for x, y in SCREEN_APERTURE]

normal = norm(cross(sub(outer[1],outer[0]), sub(outer[3],outer[0])))
plates = [c for c,t in zip(cubes,tags) if c.tex and t.pass_ != "glass" and abs(dot(normal,c.basis[2])) >= 0.99]

def opaque(c, point):
    delta = sub(point,c.center)
    if abs(dot(delta,c.basis[2])) > 0.6:
        return False
    u,v = [dot(delta,axis)/size + 0.5 for axis,size in zip(c.basis[:2],c.size)]
    if not (-1e-8 <= u <= 1+1e-8 and -1e-8 <= v <= 1+1e-8):
        return False
    w,h,rgba = c.tex
    i,j = min(int(u*w),w-1), min(int(v*h),h-1)
    return rgba[4*(j*w+i)+3] == 255

def mix(a,b,t):
    return add(a,mul(sub(b,a),t))

for i in range(4):
    for step in range(401):
        start = mix(outer[i-1],outer[i],step/400)
        end = mix(inner[i-1],inner[i],step/400)
        for row in range(1,40):
            point = mix(start,end,row/40)
            assert any(opaque(c,point) for c in plates), (i,point)

def check(region, direction, sign=None):
    bar, = [c for c,t in zip(cubes,tags) if t.region == "body." + region
            and (sign is None or c.center[0] * sign < 0)]
    assert bar.size[0] > bar.size[1]
    assert abs(dot(bar.basis[0], norm(direction))) > 1 - 1e-9, region
    assert set(bar.tex.rgba[3::4]) == {255}, region
    return bar

for i in range(4):
    j = (i + 1) % 4
    check(f"screenFrame.{i}", sub(outer[j], outer[i]))
    check(f"rubber.{i}", sub(inner[j], inner[i]))
for i in range(2):
    check(f"wiper.{i}", (1, 0.053, screen_z(0.053) - screen_z(0)))
    for sign in (1, -1):
        direction = sub(corner(37.9, sign), corner(26.8, sign))
        pillar = check(f"a.{i}", direction, sign)
        w, h, rgba = pillar.tex
        for row in range(h):
            start = 4 * w * row
            assert rgba[start:start+4*w] == rgba[start:start+4] * w
`,
  );
});

it("registers compound rotations before pass splitting", async () => {
  const counts = JSON.parse(
    await worker.run(
      body +
        `
import suv_plate_export as export
grouped = [export.plate_export.source_cube(c)._replace(group=t.assembly) for c,t in zip(cubes,tags)]
export.passes.check_assemblies(grouped, body.ASSEMBLIES, frame=export.FRAME)
print(json.dumps(body.ASSEMBLIES))
`,
    ),
  );
  expect(counts).toEqual({
    body_front_fender: 94,
    body_rear_arch: 83,
    body_tub: 10,
    body_pillars: 25,
    body_returns: 19,
    body_top: 2,
    body_windscreen: 8,
    body_undertray: 3,
    body_gate: 0,
    body_spare: 84,
  });
});

it("keeps all six body bounds within half a pixel of the frozen outline", async () => {
  await worker.run(
    body +
      `
# Frozen export 91b80bf5, excluding the front bumper and running gear.
# Transparent corners of the frozen fender rectangles extend to x 22.94.
# Only visible samples (outermost at x 20.501) contribute to the silhouette.
bounds = [(-20.501,20.501), (9.165,39.45), (-43.884,52.73)]
def outline(c):
    if c.tex:
        yield from visible_centres(c)
    else:
        for signs in itertools.product((-1,1),repeat=3):
            yield tuple(c.center[i] + sum(s * width * axis[i] / 2 for s,width,axis in zip(signs,c.size,c.basis))
                        for i in range(3))
points = [point for c in cubes for point in outline(c)]
for i, (low, high) in enumerate(bounds):
    corners = [p[i] for p in points]
    assert abs(min(corners)-low) <= 0.5 and abs(max(corners)-high) <= 0.5, (i,min(corners),max(corners))
`,
  );
});

it("keeps visible plate texels clear of the four doors and both pairs of lamp openings", async () => {
  await worker.run(
    body +
      `
from suv_plate_dims import DOOR_OUTLINES, HEADLIGHT_OPENING, TAIL_LIGHT_OPENING, glass_x
(hx, hy, hz), radius = HEADLIGHT_OPENING
(x0,x1), (y0,y1), plane = TAIL_LIGHT_OPENING
for c, tag in zip(cubes, tags):
    if not c.tex:
        continue
    for x,y,z in visible_centres(c):
        if abs(z-hz) <= 0.1:
            assert math.hypot(abs(x)+hx, y-hy) >= radius, tag.region
        if abs(z-plane) <= 0.1:
            assert not (x0 < abs(x) < x1 and y0 < y < y1), (tag.region,x,y,z)
        skin = 18 if y < 26.8 else -glass_x(y)
        if abs(abs(x)-skin) > 0.15:
            continue
        for name, outline in DOOR_OUTLINES.items():
            if (x < 0) != name.endswith("l") or not in_poly(z,y,outline):
                continue
            # The kit paints up to 0.12 px beyond a shared polygon edge.
            distance = min(seg_dist(z,y,p,outline[i-1]) for i,p in enumerate(outline))
            assert distance <= 0.12, (name, tag.region, x,y,z,distance)
`,
  );
});

it("leaves the seat bay open between the frozen floor and roof lining", async () => {
  await worker.run(
    body +
      `
from suv_plate_dims import CABIN_FLOOR_Y, CUSHION_Y, SEAT_PIVOTS, roof
by_region = {t.region:c for t,c in zip(tags,cubes)}
floor = by_region["body.floor"]
assert floor.center[1] == CABIN_FLOOR_Y == 14.94
underside = 0.58
lining = by_region["body.lining"]
assert abs(roof(lining.center[2]) - lining.center[1] + lining.size[2]/2 - underside) < 0.001
for _,_,z in SEAT_PIVOTS.values():
    assert CABIN_FLOOR_Y < CUSHION_Y < roof(z) - underside
for c,t in zip(cubes,tags):
    if c.tex:
        for x,y,z in visible_centres(c):
            if abs(x) < 10 and -9 < z < 20:
                assert y <= CABIN_FLOOR_Y + 0.001 or y >= roof(z) - underside, t.region
`,
  );
});
