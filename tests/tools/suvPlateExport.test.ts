import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = async (script: string) =>
  JSON.parse(
    await python.run(`import json, struct, sys
sys.path.insert(0, 'tools')
import suv_plate_export as exp
import suv_plate_palette as P
from suv_plate_model import Tag, build_car
from plate_kit import Cube, Tex
identity = ((1,0,0),(0,1,0),(0,0,1))
def cube(group='body', color=None, tex=None, basis=identity):
    return Cube(group, (3,5,7), (2,4,6), basis, color, tex)
def tag(pass_='fixed'):
    return Tag('test', '', pass_, '', 4)
def bones(p):
    return {b['name']: b['cubes'] for b in p.geometry['minecraft:geometry'][0]['bones']}
def pixels(data):
    return list(struct.iter_unpack('4B', data))
pilot = None
def built_pilot():
    global pilot
    if pilot is None:
        cubes, tags = build_car()
        pilot = (cubes, tags, exp.build(cubes, tags, 'geometry.yasu_ride.suv_plate_pilot'))
    return pilot
${script}`),
  );

it.each([false, true])(
  "splits a mixed plate between paint and fixed, visible from both sides (mirrored %s)",
  async (mirrored) => {
    expect(
      await run(`basis = ((${mirrored ? -1 : 1},0,0),*identity[1:])
paint, other = P.PAINT_SHADES[0], P.TYRE
tex = Tex(2,2,bytes((*paint,255,*other,255,*P.PAINT_SHADES[3],255,*P.RIM,255)))
built = exp.build([cube(tex=tex, basis=basis)], [tag()], 'geometry.yasu_ride.t')
def sample(p, side):
    faces = bones(p)['body'][0]['uv']
    assert set(faces) == {'north','south'}
    u,v = faces[side]['uv']
    w,h = faces[side]['uv_size']
    return [tuple(p.pixels[i:i+4]) for y in range(2) for x in range(2)
            for i in [4*(int(v+h*(y+.5)/2)*p.layout.size[0]+int(u+w*(x+.5)/2))]]
for side in ('north','south'):
    f, p = sample(built.fixed, side), sample(built.paint, side)
    expected = [(*P.PAINT_SHADES[3],255),(*P.RIM,255),(*paint,255),(*other,255)]
    if (side == 'north') != ${mirrored ? "True" : "False"}:
        expected = [expected[i] for i in (1,0,3,2)]
    for i, col in enumerate(expected):
        visible, hidden = (p, f) if col[:3] in P.PAINT_SHADES else (f, p)
        assert visible[i] == col and hidden[i][3] == 0, (side, i)
print(json.dumps(1))`),
    ).toBe(1);
  },
);

it("keeps partial alpha only in the glass pass", async () => {
  expect(
    await run(`cubes, tags, built = built_pilot()
glass = [t for t in tags if t.pass_ == 'glass']
panes = sum(len(c) for c in bones(built.glass).values())
assert panes == len(glass) and panes > 0, (panes, len(glass))
partial = lambda data: [a for a in data[3::4] if 0 < a < 255]
assert partial(built.glass.pixels)
assert not any(partial(p) for p in (built.fixed.pixels, built.paint.pixels, built.lit.pixels))
assert sum(len(c) for c in bones(built.fixed).values()) > 0
print(json.dumps(sorted(set(partial(built.glass.pixels)))))`),
  ).toEqual([100]);
});

it("keeps every alpha-tested texel binary", async () => {
  expect(
    await run(`cubes, tags, built = built_pilot()
for data in (built.fixed.pixels, built.paint_pixels, built.khaki_pixels):
    assert set(data[3::4]) <= {0, 255}
try:
    exp.build([cube(tex=Tex(1,1,bytes((*P.TYRE,128))))], [tag()], 'geometry.yasu_ride.t')
except ValueError as e:
    print(json.dumps(str(e)))`),
  ).toMatch(/partial-alpha/);
});

it("bakes khaki from the paint shades", async () => {
  expect(
    await run(`cubes, tags, built = built_pilot()
paint, khaki = pixels(built.paint_pixels), pixels(built.khaki_pixels)
assert len(paint) == len(khaki) and any(px[3] for px in paint)
shades = set()
for p, k in zip(paint, khaki, strict=True):
    if not p[3]:
        assert k[3] == 0
        continue
    shades.add(p[:3])
    assert p[:3] in P.PAINT_SHADES and p[0] == p[1] == p[2]
    assert k == (*[round(p[0] * c / 255) for c in P.KHAKI], 255), (p, k)
print(json.dumps(len(shades) > 1))`),
  ).toBe(true);
});

it("pads every region with a two-texel gutter", async () => {
  const gaps = await run(`cubes, tags, built = built_pilot()
assert exp.ATLAS_RULES.gutter_px == 2
def gap(a, b):
    dx = max(a[0] - (b[0] + b[2]), b[0] - (a[0] + a[2]), 0)
    dy = max(a[1] - (b[1] + b[3]), b[1] - (a[1] + a[3]), 0)
    return max(dx, dy)
out = []
for p in (built.paint, built.fixed):
    rects = sorted({(p.layout.placement(r.name).x, p.layout.placement(r.name).y, r.width, r.height)
                    for r in p.layout.regions})
    assert len(rects) > 1
    out.append(min(gap(a, b) for i, a in enumerate(rects) for b in rects[i + 1:]))
print(json.dumps(out))`);
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2);
});

it("puts wheel_fl on the same side as the shipped SUV, at the front", async () => {
  expect(
    await run(`from pathlib import Path
shipped = json.loads(Path('packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json').read_text())
shipped = {b['name']: b for b in shipped['minecraft:geometry'][0]['bones']}
cubes, tags, built = built_pilot()
ours = {b['name']: b for b in built.fixed.geometry['minecraft:geometry'][0]['bones']}
x, y, z = ours['wheel_fl']['pivot']
sign = lambda v: (v > 0) - (v < 0)
assert sign(x) == sign(shipped['wheel_fl']['pivot'][0]), (x, shipped['wheel_fl']['pivot'])
assert z < 0
assert abs(abs(x) - 16.9) < 1e-6 and abs(y - 9.17) < 1e-6 and abs(z + 31.55) < 1e-6
assert sign(ours['door_fl']['pivot'][0]) == sign(shipped['door_fl']['pivot'][0])
assert ours['door_fl']['pivot'][2] == -15.5
for layer in (built.fixed, built.paint, built.lit, built.glass):
    bones_by_name = {b["name"]: b for b in layer.geometry["minecraft:geometry"][0]["bones"]}
    assert {k:b.get("parent") for k,b in bones_by_name.items()} == {k:b.get("parent") for k,b in shipped.items()}
    assert all(set(b.get("locators", {})) <= set(bones_by_name[k].get("locators", {})) for k,b in shipped.items())
print(json.dumps(True))`),
  ).toBe(true);
});

it("keeps the lamp lens in the lit pass and the glass pane out of culling", async () => {
  expect(
    await run(`cubes, tags, built = built_pilot()
assert sum(len(c) for c in bones(built.lit).values()) == sum(t.pass_ == 'lit' for t in tags)
assert [b for b, c in bones(built.lit).items() if c] == ['headlights']
assert [b for b, c in bones(built.glass).items() if c] == ['door_fl']
assert all(len(c['uv']) == 2 for c in bones(built.glass)['door_fl'])
print(json.dumps([len(built.culls), all(c is not None for c in built.culls)]))`),
  ).toEqual([2, true]);
});

it("rejects a compound rotation outside a declared assembly and an unknown bone", async () => {
  expect(
    await run(`from cube_tilt import cube_matrix
basis = tuple(zip(*cube_matrix((15,30,0))))
exp.build([cube('body', P.TYRE, basis=basis)], [tag()._replace(assembly='body_fender_fl')], 'geometry.yasu_ride.t')
errors = []
for group in ('root', 'unknown'):
    try:
        exp.build([cube(group, P.TYRE, basis=basis)], [tag()], 'geometry.yasu_ride.t')
    except ValueError as e:
        errors.append(str(e))
print(json.dumps(errors))`),
  ).toEqual([
    "compound rotation outside a declared assembly: root",
    "Unknown bone: unknown",
  ]);
});

it("writes the paint, khaki, fixed, glass and lit textures with their material maps", async () => {
  expect(
    await run(`from pathlib import Path
from tempfile import TemporaryDirectory
from render_preview import read_png_bytes
cubes, tags, built = built_pilot()
with TemporaryDirectory() as temp:
    directory = Path(temp)
    exp.write_textures(exp.texture_io.Outputs(False), directory, 'suv_pilot', built, 16)
    names = {p.stem for p in directory.glob('*.png')}
    assert names == {'suv_pilot_paint','suv_pilot_khaki','suv_pilot_fixed','suv_pilot_fixed_mer',
                     'suv_pilot_glass','suv_pilot_lit','suv_pilot_lit_mer'}, names
    def doc(stem):
        return json.loads((directory / (stem+'.texture_set.json')).read_text())['minecraft:texture_set']
    assert doc('suv_pilot_paint')['metalness_emissive_roughness'] == [0,0,16]
    assert doc('suv_pilot_khaki')['metalness_emissive_roughness'] == [0,0,16]
    assert doc('suv_pilot_glass')['metalness_emissive_roughness'] == [0,0,32]
    assert doc('suv_pilot_fixed')['metalness_emissive_roughness'] == 'suv_pilot_fixed_mer'
    w, h, glass = read_png_bytes(directory / 'suv_pilot_glass.png')
    assert (w, h) == built.glass.layout.size and glass == built.glass.pixels
    w, h, tint = read_png_bytes(directory / 'suv_pilot_paint.png')
    assert tint == built.paint_pixels
    w, h, khaki = read_png_bytes(directory / 'suv_pilot_khaki.png')
    assert khaki == built.khaki_pixels
with TemporaryDirectory() as temp:
    directory = Path(temp)
    exp.write_textures(exp.texture_io.Outputs(False), directory, 'suv_pilot', built, 90, paint_only=True)
    only = sorted(p.stem for p in directory.glob('*.png'))
print(json.dumps(only))`),
  ).toEqual(["suv_pilot_khaki", "suv_pilot_paint"]);
});

it("stays within the pilot share of the texture budget", async () => {
  const [decoded, glass] = await run(`cubes, tags, built = built_pilot()
total = (len(built.fixed.pixels) * 2 + len(built.paint_pixels) + len(built.khaki_pixels)
         + len(built.lit.pixels) * 2)
print(json.dumps([total, [len(built.glass.pixels), *built.glass.layout.size]]))`);
  // 4 MiB for the whole car, shared by cube count: the pilot holds 200 of 1,600 cubes.
  expect(decoded).toBeLessThanOrEqual((4 * 1024 ** 2 * 200) / 1600);
  // The blended glass atlas is a separate texture, so its bytes are not part of the sum above.
  const [bytes, width, height] = glass;
  expect(bytes).toBe(4 * width * height);
});
