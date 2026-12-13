import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

const setup = `
import sys, json, hashlib, itertools, math
from pathlib import Path
from collections import Counter
sys.path.insert(0, "tools")
from suv_plate_model import build_car
from suv_plate_dims import WHEEL_CENTRES, TYRE_R
from suv_plate_wheels import ASSEMBLIES
from plate_kit import to_json, add, mul
import suv_plate_export as export
cubes, tags = build_car()
wheels = [(c,t) for c,t in zip(cubes,tags) if t.area == "wheels"]
`;

it("matches the frozen wheels and pins the port when the private prototype is absent", async () => {
  expect(
    await worker.run(`${setup}
records = to_json([c for c,t in wheels])
metadata = [{"area": t.area, "pass": t.pass_, "region": t.region, "density": t.density} for c,t in wheels]
assert len(wheels) == 405
frozen = Path("spike/suv-plates/frozen-wheels")
if frozen.exists():
    raw = (frozen / "cubes.json").read_bytes()
    assert hashlib.sha256(raw).hexdigest() == "ead093d7a74df468b25c1f840bf4c39221458b4df477d315b463cadcf0af883f"
    source = json.loads(raw)
    labels = json.loads((frozen / "tags.json").read_text())
    source["cubes"] = [c for c,t in zip(source["cubes"], labels, strict=True) if t["area"] == "wheels"]
    assert source == records
    assert metadata == [t for t in labels if t["area"] == "wheels"]
assert hashlib.sha256(json.dumps(metadata, sort_keys=True).encode()).hexdigest() == "d0db19cd5fecb5810000cb44637d51cc9a9be12965c6d82b80881728603d4d20"
print(hashlib.sha256(json.dumps(records, sort_keys=True, separators=(",", ":")).encode()).hexdigest(), end="")
`),
  ).toBe("3689a4af4c9fe7f31a1e86d5aeadc31616123637063d9016d8f2250f598509eb");
});

it("keeps the axles and shocks fixed and shares all four wheels' UVs", async () => {
  await worker.run(`${setup}
assert ASSEMBLIES == dict(wheels_fl=76, wheels_fr=64, wheels_rl=76, wheels_rr=64,
                          wheels_axles=16, wheels_suspension=20)
assert Counter(t.assembly for c,t in wheels if c.group == "body") == dict(wheels_axles=25, wheels_suspension=28)
fixed = export.build(cubes,tags,"geometry.test",complete=True).fixed
uv = {b["name"]: [c["uv"] for c in b["cubes"]] for b in fixed.geometry["minecraft:geometry"][0]["bones"]}
for bone, (x,y,z) in WHEEL_CENTRES.items():
    plates = [(c,t) for c,t in wheels if c.group == bone]
    assert len(plates) == len(uv[bone]) == 88
    assert uv[bone] == uv["wheel_fl"]
    assert all(t.assembly == "wheels_" + bone[-2:] for c,t in plates)
    tread = [c for c,t in plates if t.region == "wheel.tread"]
    assert len(tread) == 24
    assert all(math.isclose(c.center[0], math.copysign(18.6,x)) for c in tread)
    def corners(c):
        for signs in itertools.product((-1,1),repeat=3):
            p = c.center
            for sign,size,axis in zip(signs,c.size,c.basis):
                p = add(p,mul(axis,sign*size/2))
            yield p
    radius = max(math.hypot(h-y,d-z) for c in tread for _,h,d in corners(c))
    assert abs(radius - TYRE_R) < 0.1, (bone,radius)
`);
});

it("clears the opaque body plates with all wheels deployed", async () => {
  await worker.run(`${setup}
from plate_kit import dot, cross, sub
def span(cube, axis):
    return sum(abs(dot(axis, v)) * size / 2 for v, size in zip(cube.basis, cube.size))

def separate(a, b):
    delta = sub(a.center, b.center)
    axes = (*a.basis, *b.basis, *(cross(u,v) for u in a.basis for v in b.basis))
    return any(abs(dot(delta, axis)) > span(a, axis) + span(b, axis) for axis in axes)

# Both the arch and the circular inner sidewall have transparent corners.
def solid_cells(c):
    if c.tex is None:
        yield c
        return
    w,h,rgba = c.tex
    dx,dy = c.size[0]/w,c.size[1]/h
    for index, alpha in enumerate(rgba[3::4]):
        if alpha:
            j,i = divmod(index,w)
            u = mul(c.basis[0],(i+0.5-w/2)*dx)
            v = mul(c.basis[1],(j+0.5-h/2)*dy)
            yield c._replace(center=add(c.center,add(u,v)),size=(dx,dy,c.size[2]))

body = [c for c,t in zip(cubes,tags) if t.area == "body"]
assert body
for wheel,tag in wheels:
    if wheel.group in WHEEL_CENTRES:
        for panel in body:
            if not separate(wheel,panel):
                for cell in solid_cells(panel):
                    if not separate(wheel, cell):
                        assert all(separate(tread, cell) for tread in solid_cells(wheel)), (
                            wheel.group, tag.region, panel.center)
`);
});
