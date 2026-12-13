import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const worker = startPythonWorker();
afterAll(() => worker.close());

const lamps = `
import hashlib, json, sys
from pathlib import Path
sys.path.insert(0, "tools")
import plate_kit
import suv_plate_lamps as lamps
from suv_plate_model import SuvKit, _forward_depth
kit = SuvKit().area("lamps")
lamps.build(kit)
cubes, tags = kit.cubes, kit.tags
`;

it("matches the frozen lamp plates, texture bytes and tags", async () => {
  const hashes = JSON.parse(
    await worker.run(
      lamps +
        `
generated = plate_kit.to_json(cubes)["cubes"]
# Restore the prototype's reversed depth and texture U on forward-facing mirrors.
mirrored = {20, 21, 22, 23, 24, 25, 26, 28, 37, 38}
records = plate_kit.to_json([_forward_depth(c) if i in mirrored else c for i,c in enumerate(cubes)])["cubes"]
metadata = [dict(area=t.area, region=t.region, density=t.density, **{"pass":t.pass_}) for t in tags]
# The full prototype is private. CI pins the same loaded lamp records independently of other areas.
folder = Path("spike/suv-plates/frozen-lamps")
if folder.exists():
    raw = (folder/"cubes.json").read_bytes()
    assert hashlib.sha256(raw).hexdigest() == "0922d374d741e03a24ad05d250494b3ad145c6a539a11d4c232a9cd39a596e62"
    source = json.loads(raw)["cubes"]
    labels = json.loads((folder/"tags.json").read_text())
    assert len(source) == len(labels)
    assert list(zip(records, metadata)) == [(c,t) for c,t in zip(source, labels) if t["area"] == "lamps"]
def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",",":")).encode()).hexdigest()
print(json.dumps([len(records), len(metadata), digest(generated), digest(records), digest(metadata)]))
`,
    ),
  );
  expect(hashes).toEqual([
    40,
    40,
    "6cf22d9700a5daa71dd9f1070ca0d4bca1ada46c307d8ed9255df5643b3bdaa9",
    "6e4c9556a337aa9bc171e3e28af25192148b9fe6b56f5076bcf794ceb842d0d2",
    "498f8d71856f636fc3466d12c2109ae265631ab5170124208cdcf58887028d75",
  ]);
});

it("registers compound rotations before pass splitting", async () => {
  const counts = JSON.parse(
    await worker.run(
      lamps +
        `
import suv_plate_export as export
grouped = [export.plate_export.source_cube(c)._replace(group=t.assembly) for c,t in zip(cubes,tags)]
export.passes.check_assemblies(grouped, lamps.ASSEMBLIES, frame=export.FRAME)
print(json.dumps(lamps.ASSEMBLIES))
`,
    ),
  );
  expect(counts).toEqual({
    lamps_head: 0,
    lamps_fender: 2,
    lamps_tail: 14,
  });
});

it("mirrors the twenty regions and keeps both projector lenses opaque and nonblack", async () => {
  await worker.run(
    lamps +
      `
from collections import Counter
from struct import iter_unpack
from plate_kit import mirror_x, mul
assert Counter(c.group for c in cubes) == {"body":16, "headlights":14, "tail_lights":10}
assert len(set(t.region for t in tags)) == 20
assert tags[:20] == tags[20:]
for left, right in zip(cubes[:20], cubes[20:]):
    x, y, z = map(mirror_x, left.basis)
    expected = left._replace(center=mirror_x(left.center), basis=(x, y, mul(z, -1)))
    if z == (0, 0, 1):
        expected = _forward_depth(expected)
    assert right == expected
for c,t in zip(cubes,tags):
    assert t.pass_ == ("fixed" if c.group == "body" else "lit")
    if t.pass_ == "lit":
        assert all(a == 255 and min(r,g,b) > 0 for r,g,b,a in iter_unpack("4B", c.tex[2])), t
for half in (cubes[:20], cubes[20:]):
    strips = half[:5]
    assert all(c.group == "headlights" for c in strips)
    for a,b in zip(strips,strips[1:]):
        assert abs(a.center[1]+a.size[1]/2 - (b.center[1]-b.size[1]/2)) < 1e-10
`,
  );
});

it("shares mirrored bar and reflector tiles with opposite U directions", async () => {
  await worker.run(
    lamps +
      `
import suv_plate_export as export
built = export.build(cubes, tags, "geometry.test")
def check_pair(layer, bone, region):
    parts = next(b["cubes"] for b in layer.geometry["minecraft:geometry"][0]["bones"] if b["name"] == bone)
    names = [t.region for c,t in zip(cubes,tags) if c.group == bone]
    left, right = [part["uv"] for part,name in zip(parts,names,strict=True) if name == region]
    for side in ("north", "south"):
        u,v = left[side]["uv"]
        w,h = left[side]["uv_size"]
        assert right[side]["uv"] == [u+w,v]
        assert right[side]["uv_size"] == [-w,h]
check_pair(built.fixed, "body", "lamps.reflector")
for layer in (built.fixed, built.lit):
    check_pair(layer, "headlights", "lamps.bar")
`,
  );
});

it("writes the probe through the default lit guard with emissive MER on every lamp face", async () => {
  await worker.run(`
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
sys.path.insert(0, "tools")
import mer, region_atlas, suv_plate_export as export
from render_preview import read_png_bytes
from suv_plate_model import build_car
lit = export.build(*build_car(), "geometry.test", complete=True).lit
with TemporaryDirectory() as temp:
    path = Path(temp)
    export.passes.write_lit(export.texture_io.Outputs(False), path, "probe", lit)
    w, h, pixels = read_png_bytes(path / "probe_lit_mer.png")
    sample = export.texture_io.texel_reader(w, pixels)
    for bone in lit.geometry["minecraft:geometry"][0]["bones"]:
        for cube in bone["cubes"]:
            for face in cube["uv"].values():
                rect = region_atlas.UvRect.of(face).texels()
                for y in range(rect.y0, rect.y1):
                    for x in range(rect.x0, rect.x1):
                        assert tuple(sample(x,y)) == tuple(mer.MER_LIT.rgba())
`);
});

it("shows both projectors in the lamp-on comparison with the exported glow mask", async () => {
  await worker.run(`
import sys
from pathlib import Path
sys.path.insert(0, "tools")
import vehicle_compare as compare
from vehicle_compare import preview
layer = preview.PassLayer(str(compare.PROBE_MODELS / "suv_plate_lit.geo.json"),
                          str(compare.PROBE_TEXTURES / "suv_plate_lit.png"), "lit")
model = preview.load_pass_model(Path(compare.PROBE_RP), [layer], None)
pose = preview.POSES["suv-flying-headlights.png"]
polygons, _ = compare._suv_pose(model, pose, None, {})
halos = [quad for quad,rgb,group in polygons if group == "lamp" and rgb == (255,255,255)]
assert {quad[0][0] > 0 for quad in halos} == {False, True}
`);
});
