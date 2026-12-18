import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

const front = `
import hashlib, json, math, sys
sys.path.insert(0, "tools")
import plate_kit
import suv_plate_front as front
from suv_plate_model import SuvKit

kit = SuvKit().area("front")
front.build(kit)
cubes, tags = kit.cubes, kit.tags
`;

it("pins the front records, texture bytes and region tags", async () => {
  const hashes = JSON.parse(
    await worker.run(
      front +
        `
generated = plate_kit.to_json(cubes)["cubes"]
metadata = [dict(area=t.area, region=t.region, density=t.density, **{"pass":t.pass_}) for t in tags]
def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",",":")).encode()).hexdigest()
print(json.dumps([len(generated), len(metadata), digest(generated), digest(metadata)]))
`,
    ),
  );
  expect(hashes).toEqual([
    171,
    171,
    "7c26da1efd65c15422ef6d70166ab029e16e707082e42921a6aae9b47804fc72",
    "553170086165da6f8d5541985987d36b327e6c4b178a7efc4d3dc817d33266ba",
  ]);
});

it("registers the front compound rotations before pass splitting", async () => {
  const counts = JSON.parse(
    await worker.run(
      front +
        `
import suv_plate_export as export
grouped = [export.plate_export.source_cube(c)._replace(group=t.assembly) for c,t in zip(cubes,tags)]
assert {t.assembly for t in tags} == set(front.ASSEMBLIES)
export.passes.check_assemblies(grouped, front.ASSEMBLIES, frame=export.FRAME)
print(json.dumps(front.ASSEMBLIES))
`,
    ),
  );
  expect(counts).toEqual({
    front_grille: 82,
    front_scoop: 16,
    front_bumper: 15,
    front_skid: 0,
    front_winch: 0,
    front_fog: 10,
    front_tow: 2,
  });
});

it("cuts eight enclosed slots into one fixed plate over dark mesh", async () => {
  await worker.run(
    front +
      `
def fixed(name):
    [cube] = [c for c,t in zip(cubes,tags) if t.region == "front."+name and t.pass_ == "fixed"]
    return cube
slots, mesh = fixed("slots"), fixed("mesh")
assert slots.center[2] < mesh.center[2]
pixels = mesh.tex[2]
assert all(p == 255 for p in pixels[3::4])
assert max(max(pixels[i::4]) for i in range(3)) <= 32
w,h,rgba = slots.tex
holes = {(i%w,i//w) for i,a in enumerate(rgba[3::4]) if a == 0}
sizes = []
while holes:
    stack = [holes.pop()]
    size = 0
    while stack:
        x,y = stack.pop()
        assert 0 < x < w-1 and 0 < y < h-1
        size += 1
        for p in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
            if p in holes:
                holes.remove(p)
                stack.append(p)
    sizes.append(size)
assert sizes == [60]*8, sizes
`,
  );
});

it("keeps both headlight openings clear and masks all four lens corners", async () => {
  await worker.run(
    front +
      `
from plate_kit import add, mul
from suv_plate_dims import HEADLIGHT_OPENING, BEZEL
(hx,hy,hz), radius = HEADLIGHT_OPENING
masks = []
for c,t in zip(cubes,tags):
    if not c.tex:
        continue
    w,h,rgba = c.tex
    if t.region == "front.cornerFill":
        masks.append(c.center[0])
        assert c.center[2] < hz
        assert all(rgba[4*i+3] == 255 for i in (0,w-1,w*(h-1),w*h-1))
    for i,alpha in enumerate(rgba[3::4]):
        if not alpha:
            continue
        u = ((i%w+0.5)/w-0.5)*c.size[0]
        v = ((i//w+0.5)/h-0.5)*c.size[1]
        x,y,z = add(c.center, add(mul(c.basis[0],u), mul(c.basis[1],v)))
        if z <= BEZEL[0][1]:
            assert math.hypot(abs(x)+hx,y-hy) >= radius, (t.region,x,y,z)
assert sorted(masks) == [hx,-hx]
`,
  );
});
