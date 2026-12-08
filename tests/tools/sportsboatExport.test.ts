import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = async (script: string) =>
  JSON.parse(
    await python.run(`import json, sys, itertools, struct
sys.path.insert(0, 'tools')
import sportsboat_export as boat
from sportsboat_model import DISPLAY
from plate_kit import Cube, Tex
from cube_tilt import cube_matrix, corners
from sportsboat_palette import C, HELM_C, HULL_PAINTS, PROTOTYPE_PAINT, paint_shades
identity = ((1,0,0),(0,1,0),(0,0,1))
def cube(group, color=None, tex=None, basis=identity):
    return Cube(group, (3,5,7), (2,4,6), basis, color, tex)
def bones(p):
    return {b['name']: b['cubes'] for b in p.geometry['minecraft:geometry'][0]['bones']}
${script}`),
  );

it("preserves every source corner through frame conversion and basis reflection", async () => {
  const angle = fc.integer({ min: -180, max: 180 });
  await fc.assert(
    fc.asyncProperty(
      angle,
      angle,
      angle,
      fc.boolean(),
      async (x, y, z, mirrored) => {
        expect(
          await run(`basis = list(zip(*cube_matrix((${x},${y},${z}))))
if ${mirrored ? "True" : "False"}:
    basis[0] = tuple(-v for v in basis[0])
source = cube('hull', C['white'], basis=basis)
actual = corners(bones(boat.build([source], DISPLAY).fixed)['body'][0])
wanted = [[g*(source.center[i]+sum(signs[j]*source.size[j]*basis[j][i] for j in range(3)))
           for i,g in enumerate((-1,1,-1))] for signs in itertools.product((-.5,.5), repeat=3)]
print(json.dumps(max(min(max(abs(a-b) for a,b in zip(p,q)) for q in actual) for p in wanted)))`),
        ).toBeLessThan(0.01);
      },
    ),
    { numRuns: 20 },
  );
});

it.each([false, true])(
  "splits mixed plate texels and preserves both face directions (mirrored %s)",
  async (mirrored) => {
    expect(
      await run(`basis = ((${mirrored ? -1 : 1},0,0),*identity[1:])
tex = Tex(2,2,bytes((*C['blue'],255,*C['white'],255,*C['groove'],180,*C['gloss'],255)))
built = boat.build([cube('deck', tex=tex, basis=basis),cube('headlights',C['white'])], DISPLAY)
def sample(p, data, side):
    faces = bones(p)['windshield'][0]['uv']
    assert set(faces) == {'north','south'}
    u,v = faces[side]['uv']
    w,h = faces[side]['uv_size']
    return [tuple(data[i:i+4]) for y in range(2) for x in range(2)
            for i in [4*(int(v+h*(y+.5)/2)*p.layout.size[0]+int(u+w*(x+.5)/2))]]
for side in ('north','south'):
    f = sample(built.fixed,built.fixed.pixels,side)
    p = sample(built.paint,built.paint.pixels,side)
    expected = [(*C['groove'],180),(*C['gloss'],255),(*C['blue'],255),(*C['white'],255)]
    if (side == 'north') != ${mirrored ? "True" : "False"}:
        expected = [expected[i] for i in (1,0,3,2)]
    for i,col in enumerate(expected):
        visible, hidden = (p,f) if col[:3] in (C['blue'],C['groove']) else (f,p)
        assert visible[i] == col and hidden[i][3] == 0
print(json.dumps([[len(v) for v in bones(p).values()] for p in (built.fixed,built.paint,built.lit)]))`),
    ).toEqual([
      [0, 1, 1, 1],
      [0, 0, 0, 1],
      [0, 0, 1, 0],
    ]);
  },
);

it("culls shared solid hull faces and preserves plate and headlight faces in the fixed pass", async () => {
  expect(
    await run(`white = C['white']
opaque = Tex(1,1,bytes((*white,255)))
glass = Tex(1,1,bytes((*white,128)))
built = boat.build([
    Cube('hull', (0,0,0), (2,2,2), identity, white, None),
    Cube('hull', (0,0,1), (3,3,.2), identity, None, opaque),
    Cube('hull', (0,0,0), (1,1,.1), identity, None, glass),
    Cube('hull', (0,0,10), (2,2,2), identity, white, None),
    Cube('hull', (0,0,12), (2,2,2), identity, white, None),
    Cube('headlights', (0,0,20), (1,1,1), identity, white, None),
    Cube('headlights', (0,0,20), (3,3,3), identity, white, None),
], DISPLAY)
fixed = bones(built.fixed)
all_faces = {'north','south','east','west','up','down'}
hulls = {c['pivot'][2]: set(c['uv']) for c in fixed['body'] if c['size'] == [2,2,2]}
assert hulls[0] == all_faces, hulls[0]
assert hulls[-10] == all_faces - {'north'}, hulls[-10]
assert hulls[-12] == all_faces - {'south'}, hulls[-12]
lamps = {tuple(c['size']): set(c['uv']) for c in fixed['headlights']}
assert lamps == {(1,1,1): all_faces, (3,3,3): all_faces}, lamps
pane, = fixed['windshield']
print(json.dumps(sorted(pane['uv'])))`),
  ).toEqual(["north", "south"]);
});

it("counts compound headlamps and rejects a compound console of the same shape", async () => {
  const setup = `basis = tuple(zip(*cube_matrix((15,30,0))))
lamp = cube('headlights', C['white'], basis=basis)`;
  expect(
    await run(`${setup}
built = boat.build([lamp], DISPLAY)
print(json.dumps([built.assemblies['headlights'], len(bones(built.lit)['headlights'])]))`),
  ).toEqual([1, 1]);
  await expect(
    run(`${setup}
boat.build([lamp, cube('console', C['gloss'], basis=basis)], DISPLAY)`),
  ).rejects.toThrow(/compound rotation outside a declared assembly/);
});

it("recolours only paint RGB across every texel of every variant and preserves alpha", async () => {
  expect(
    await run(`source = [(*C['blue'],255), (*C['blueLight'],128), (*C['groove'],0), (*C['white'],0)]
tile = Tex(2,2,b''.join(bytes(px) for px in source))
built = boat.build([cube('deck',tex=tile), cube('hull', C['groove'])], DISPLAY)
def pixels(data):
    return list(struct.iter_unpack('4B',data))
original = pixels(built.paint.pixels)
assert set(source) <= set(original)
variants = {}
for (name,base), variant in zip(HULL_PAINTS.items(),built.paint_variants,strict=True):
    assert variant.name == ('sportsboat' if name == 'khaki' else 'sportsboat_'+name)
    shades = dict(zip(PROTOTYPE_PAINT,paint_shades(base),strict=True))
    variants[name] = pixels(variant.color)
    assert variants[name] == [(*shades.get(px[:3],px[:3]),px[3]) for px in original], name
for px, red, green in zip(original, variants['red'], variants['green'], strict=True):
    assert (red != green) == (px[:3] in PROTOTYPE_PAINT)
print(len(variants))`),
  ).toBe(16);
});

it("writes the paint, fixed and lit textures with their material maps", async () => {
  expect(
    await run(`from pathlib import Path
from tempfile import TemporaryDirectory
from render_preview import read_png_bytes
built = boat.build([cube('hull',C['blue']), cube('helm',HELM_C['gloss']),
                   cube('deck',C['gloss']), cube('headlights',C['white'])], DISPLAY)
with TemporaryDirectory() as temp:
    directory = Path(temp)
    textures = boat.write_textures(boat.texture_io.Outputs(False), directory, built)
    stems = {'sportsboat' if name in ('khaki','black') else 'sportsboat_'+name for name in HULL_PAINTS}
    assert textures.color_of['sportsboat_black'] == 'sportsboat'
    assert {p.stem for p in directory.glob('*.png')} == stems | {
        'sportsboat_fixed','sportsboat_fixed_mer','sportsboat_lit','sportsboat_lit_mer'}
    for stem in stems | {'sportsboat_fixed','sportsboat_lit'}:
        doc = json.loads((directory / (stem+'.texture_set.json')).read_text())['minecraft:texture_set']
        assert doc['color'] == stem
        assert doc['metalness_emissive_roughness'] == ([0,0,16] if stem in stems else stem+'_mer')
    width,height,color = read_png_bytes(directory / 'sportsboat_fixed.png')
    mw,mh,material = read_png_bytes(directory / 'sportsboat_fixed_mer.png')
    assert (width,height) == (mw,mh) == built.fixed.layout.size
    gloss = {C['gloss'],HELM_C['gloss']}
    seen = set()
    for px, coat in zip(struct.iter_unpack('4B',color),struct.iter_unpack('4B',material),strict=True):
        seen.add(px[:3])
        assert coat == ((0,0,24,255) if px[:3] in gloss else boat.mer.MER_OFF.rgba())
    assert gloss | {C['white']} <= seen
print(len(stems))`),
  ).toBe(15);
});

it("keeps full paint density when the minimum-area layout is too tall", async () => {
  expect(
    await run(`plates = [cube('hull',tex=Tex(2,130,bytes((*color,255))*260)) for color in PROTOTYPE_PAINT[:2]]
built = boat.build(plates,DISPLAY)
print(json.dumps(built.paint.layout.size))`),
  ).toEqual([5, 130]);
});

it("retains mixed plate resolution when a paint-only plate needs half density", async () => {
  expect(
    await run(`blue = bytes((*C['blue'],255))
white = bytes((*C['white'],255))
light = bytes((*C['blueLight'],255))
clear = bytes(4)
sparse = light + clear*508 + blue + clear*2 + light
pure = cube('hull',tex=Tex(513,2,clear*513 + sparse))
mixed = cube('hull',tex=Tex(4,1,(blue+white)*2))
built = boat.build([pure,mixed],DISPLAY)
face = bones(built.paint)['body'][0]['uv']['north']
u,v = face['uv']
w,h = face['uv_size']
pixel = boat.texture_io.texel_reader(built.paint.layout.size[0],built.paint.pixels)
actual = b''.join(bytes(pixel(x,y)) for y in range(v,v+h) for x in range(u,u+w))
assert actual == light + blue + clear*254 + light
print(json.dumps([c['uv']['north']['uv_size'] for c in bones(built.paint)['body']]))`),
  ).toEqual([
    [257, 1],
    [4, 1],
  ]);
});

it("places the display front parallel to and proud of the glass", async () => {
  expect(
    await run(`from math import dist
from plate_kit import norm
built = boat.build([], DISPLAY)
screen, = bones(built.fixed)['body']
points = corners(screen)
front = [sum(p[i] for p in points[:4])/4 for i in range(3)]
expected = [g*(v + 0.12*n) for v,n,g in zip(DISPLAY['center'],norm(DISPLAY['normal']),(-1,1,-1))]
assert abs(points[1][1]-points[0][1]) < 0.001
assert screen['size'] == [DISPLAY['width'],DISPLAY['height'],0.1]
print(json.dumps(dist(front,expected)))`),
  ).toBeLessThan(0.002);
});
