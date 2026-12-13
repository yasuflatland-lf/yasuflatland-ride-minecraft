import fc from "fast-check";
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
car = None
def built_car():
    global car
    if car is None:
        cubes, tags = build_car()
        car = (cubes, tags, exp.build(cubes, tags, 'geometry.yasu_ride.suv_plate'))
    return car
${script}`),
  );

it("exports the mirrored grille rectangle without an assembly", async () => {
  expect(
    await run(`from suv_plate_model import SuvKit
kit = SuvKit()
kit.mirrored().flat([(2,0,-5),(6,0,-5),(6,3,-5),(2,3,-5)], lambda p: P.TYRE)
part = bones(exp.build(kit.cubes, kit.tags, 'geometry.test').fixed)['body'][0]
print(json.dumps(part.get('rotation', [0,0,0])))`),
  ).toEqual([0, 0, 0]);
});

it.each([false, true])(
  "mirrors grille texels with reversed winding %s",
  async (reverse) => {
    expect(
      await run(`from suv_plate_model import SuvKit
pts = [(2,0,-5),(6,0,-5),(6,3,-5),(2,3,-5)]
if ${reverse ? "True" : "False"}:
    pts.reverse()
def paint(p):
    return (int(abs(p[0])*20)%256, 9, 7)
right, hand = SuvKit(), SuvKit()
right.mirrored().flat(pts, paint, res=1)
hand.flat([(-x,y,z) for x,y,z in pts], paint, res=1)
def fixed(k):
    return exp.build(k.cubes, k.tags, 'geometry.test').fixed
actual, expected = fixed(right), fixed(hand)
assert actual.geometry == expected.geometry
assert actual.layout.size == expected.layout.size
assert actual.pixels == expected.pixels
print(json.dumps(list(right.cubes[0].tex.rgba[:20:4])))`),
    ).toEqual(reverse ? [46, 63, 80, 96, 113] : [113, 96, 80, 63, 46]);
  },
);

it("exports mirrored boxes, bars and both plate windings like hand-built reflections", async () => {
  const coordinate = fc.integer({ min: -20, max: 20 });
  const extent = fc.integer({ min: 1, max: 8 });
  await fc.assert(
    fc.asyncProperty(
      extent,
      coordinate,
      coordinate,
      extent,
      extent,
      extent,
      async (x, y, z, w, h, d) => {
        await run(`from suv_plate_model import SuvKit
from plate_kit import cross, dot
from itertools import product
from math import isclose
x,y,z,w,h,d = ${[x, y, z, w, h, d]}
def corners(c, sign):
    return {tuple(round(scale * (v + sum(s * length * axis[i] / 2
            for s, length, axis in zip(signs, c.size, c.basis))), 7)
            for i, (v, scale) in enumerate(zip(c.center, (sign,1,1))))
            for signs in product((-1,1), repeat=3)}
def exported(kit):
    return bones(exp.build(kit.cubes, kit.tags, 'geometry.test').fixed)['body'][0]
def check(make, shared=False):
    left, right, hand = SuvKit(), SuvKit(), SuvKit()
    make(left, 1)
    make(right.mirrored(), 1)
    make(hand, -1)
    actual = exported(right)
    expected = exported(hand)
    assert actual == expected, (actual, expected)
    a,b = left.cubes[0], right.cubes[0]
    assert corners(a, -1) == corners(b, 1)
    u,v,n = b.basis
    assert isclose(dot(cross(u,v),n), 1)
    if a.tex:
        assert b.tex == hand.cubes[0].tex
        assert set(actual['uv']) == {'north', 'south'}
        pair = exp.build([a,b], left.tags + right.tags, 'geometry.test').fixed
        assert pair.layout.size == exp.build([a], left.tags, 'geometry.test').fixed.layout.size
    if shared:
        assert a.tex == b.tex
        pair = exp.build([a,b], left.tags + right.tags, 'geometry.test')
        first, second = bones(pair.fixed)['body']
        assert first['uv'] == second['uv']
check(lambda k,s: k.box((s*x,y,z),(s*(x+w),y+h,z+d),P.TYRE))
for dx,dy,dz in ((w,0,0),(0,h,0),(0,0,d)):
    for direction in (1,-1):
        check(lambda k,s: k.bar((s*x,y,z),(s*(x+direction*dx),y+direction*dy,z+direction*dz),1,2,P.TYRE))
pts = [(x,y,z),(x+w,y,z),(x+w,y+h,z),(x,y+h,z)]
for winding in (pts, pts[::-1]):
    def plate(k,s,paint):
        k.flat([(s*a,b,c) for a,b,c in winding], paint, res=1)
    check(lambda k,s: plate(k,s,lambda p: (int(abs(p[0])*10),int(abs(p[1])*10),67)))
    check(lambda k,s: plate(k,s,lambda p: P.TYRE), shared=True)
print(json.dumps(True))`);
      },
    ),
    { numRuns: 30 },
  );
});

it("mirrors horizontal plates without a second turn and shares their art", async () => {
  const coordinate = fc.integer({ min: -20, max: 20 });
  const short = fc.integer({ min: 1, max: 6 });
  await fc.assert(
    fc.asyncProperty(
      coordinate,
      coordinate,
      coordinate,
      short,
      short,
      fc.boolean(),
      async (x, y, z, depth, extra, flipped) => {
        await run(`from suv_plate_model import SuvKit
import cube_tilt, plate_export
x,y,z = ${[x, y, z]}
depth, width = ${depth}, ${depth + extra}
near, far = (z+depth, z) if ${flipped ? "True" : "False"} else (z, z+depth)
kit = SuvKit()
for view in (kit, kit.mirrored()):
    view.flat([(x,y,near),(x+width,y,near),(x+width,y,far),(x,y,far)],
              lambda p: (int(abs(p[0])*10)%256, int(abs(p[2])*10)%256, 67), res=1)
left, right = kit.cubes
def turns(c):
    return cube_tilt.axis_count(plate_export.convert(c, exp.FRAME)[0])
def art(c, sign):
    w, h, data = c.tex
    ex, ey, _ = c.basis
    return {tuple(round(scale*(v + ex[i]*((col+.5)/w-.5)*c.size[0] + ey[i]*((row+.5)/h-.5)*c.size[1]), 7)
                  for i, (v, scale) in enumerate(zip(c.center, (sign,1,1)))):
            data[4*(row*w+col):4*(row*w+col+1)] for row in range(h) for col in range(w)}
assert turns(left) == turns(right) == 1, (turns(left), turns(right))
assert art(left, -1) == art(right, 1)
pair = exp.build(kit.cubes, kit.tags, 'geometry.test').fixed
assert pair.layout.size == exp.build([left], kit.tags[:1], 'geometry.test').fixed.layout.size
print(json.dumps(True))`);
      },
    ),
    { numRuns: 30 },
  );
});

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
    await run(`cubes, tags, built = built_car()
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
    await run(`cubes, tags, built = built_car()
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
    await run(`cubes, tags, built = built_car()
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
  const gaps = await run(`cubes, tags, built = built_car()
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
cubes, tags, built = built_car()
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
    await run(`cubes, tags, built = built_car()
assert sum(len(c) for c in bones(built.lit).values()) == sum(t.pass_ == 'lit' for t in tags)
assert [b for b, c in bones(built.lit).items() if c] == ['headlights', 'tail_lights', 'glow_fl', 'glow_fr', 'glow_rl', 'glow_rr']
assert [b for b, c in bones(built.glass).items() if c] == ['body', 'door_fl', 'door_fr', 'door_rl', 'door_rr']
assert all(len(c['uv']) == 2 for group in bones(built.glass).values() for c in group)
print(json.dumps([len(built.culls), all(c is not None for c in built.culls)]))`),
  ).toEqual([2, true]);
});

it("rejects a compound rotation outside a declared assembly and an unknown bone", async () => {
  expect(
    await run(`from cube_tilt import cube_matrix
basis = tuple(zip(*cube_matrix((15,30,0))))
exp.build([cube('body', P.TYRE, basis=basis)], [tag()._replace(assembly='body_front_fender')], 'geometry.yasu_ride.t')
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
cubes, tags, built = built_car()
with TemporaryDirectory() as temp:
    directory = Path(temp)
    exp.write_textures(exp.texture_io.Outputs(False), directory, 'suv_plate', built, 16)
    names = {p.stem for p in directory.glob('*.png')}
    assert names == {'suv_plate_paint','suv_plate_khaki','suv_plate','suv_plate_mer',
                     'suv_plate_glass','suv_plate_lit','suv_plate_lit_mer'}, names
    def doc(stem):
        return json.loads((directory / (stem+'.texture_set.json')).read_text())['minecraft:texture_set']
    assert doc('suv_plate_paint')['metalness_emissive_roughness'] == [0,0,16]
    assert doc('suv_plate_khaki')['metalness_emissive_roughness'] == [0,0,16]
    assert doc('suv_plate_glass')['metalness_emissive_roughness'] == [0,0,32]
    assert doc('suv_plate')['metalness_emissive_roughness'] == 'suv_plate_mer'
    w, h, glass = read_png_bytes(directory / 'suv_plate_glass.png')
    assert (w, h) == built.glass.layout.size and glass == built.glass.pixels
    w, h, tint = read_png_bytes(directory / 'suv_plate_paint.png')
    assert tint == built.paint_pixels
    w, h, khaki = read_png_bytes(directory / 'suv_plate_khaki.png')
    assert khaki == built.khaki_pixels
print(json.dumps(True))`),
  ).toBe(true);
});
