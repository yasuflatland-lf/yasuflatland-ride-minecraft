import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

it("partitions every shipped SUV face and preserves its sampled texels in all dyes", () => {
  const report = execFileSync(
    "python3",
    [
      "-I",
      "-c",
      `
import json, sys
from functools import cache
from pathlib import Path
sys.path.insert(0, 'tools')
from tool_loader import load_tool
suv = load_tool('gen_suv')
texture = load_tool('suv_texture')
material = load_tool('suv_material')
palette = load_tool('suv_palette')
read_png = load_tool('render_preview').read_png

rp = Path('packs/yasu_ride_rp')
models = rp / 'models/entity/yasu_ride'
textures = rp / 'textures/entity/yasu_ride'
source, _ = suv.preview_source()
atlas = load_tool('suv_atlas').ATLAS

def coords(origin, extent):
    assert origin == int(origin) and extent == int(extent) and extent != 0
    origin, extent = int(origin), int(extent)
    return range(origin, origin + extent) if extent > 0 else range(origin - 1, origin + extent - 1, -1)

def texels(face):
    return tuple((x, y) for y in coords(face['uv'][1], face['uv_size'][1])
                 for x in coords(face['uv'][0], face['uv_size'][0]))

def owner(face):
    slots = {atlas.swatch_at(x, y) for x, y in texels(face)}
    body = palette.NAMES.index('body')
    if body in slots:
        assert slots == {body}
        return 'paint'
    return 'fixed'

def lit_bone(name):
    return name in {'headlights', 'tail_lights', 'glow_fl', 'glow_fr', 'glow_rl', 'glow_rr'}

def without(item, key):
    return {k: v for k, v in item.items() if k != key}

def pairs(stem, selects):
    target = json.loads((models / f'{stem}.geo.json').read_text())['minecraft:geometry'][0]
    assert target['description']['identifier'] == f'geometry.yasu_ride.{stem}'
    for original, packed in zip(source['bones'], target['bones'], strict=True):
        assert without(original, 'cubes') == without(packed, 'cubes')
        pending = iter(packed.get('cubes', []))
        for cube in original.get('cubes', []):
            kept = {side: face for side, face in cube['uv'].items() if selects(original['name'], face)}
            if not kept:
                continue
            piece = next(pending)
            assert without(cube, 'uv') == without(piece, 'uv')
            assert kept.keys() == piece['uv'].keys()
            for side, old in kept.items():
                new = piece['uv'][side]
                assert list(map(abs, old['uv_size'])) == list(map(abs, new['uv_size']))
                yield texels(old), texels(new)
        assert next(pending, None) is None, original['name']

def compare(stem, mappings, painter):
    image = read_png(textures / f'{stem}.png')

    @cache
    def verify(old, new):
        assert [image[y][x] for x, y in new] == [painter(x, y) for x, y in old], stem

    for old, new in mappings:
        verify(old, new)

fixed = list(pairs('suv', lambda bone, face: owner(face) == 'fixed'))
paint = list(pairs('suv_paint', lambda bone, face: owner(face) == 'paint'))
lit = list(pairs('suv_lit', lambda bone, face: lit_bone(bone)))
total = sum(len(cube['uv']) for bone in source['bones'] for cube in bone.get('cubes', []))
assert len(fixed) + len(paint) == total and fixed and paint and lit

for dye in palette.BODY_PAINTS:
    compare('suv' if dye.name == 'khaki' else f'suv_{dye.name}', paint, texture.paint_pixel(dye))
    fixed_stem = 'suv_fixed' if dye.name == 'khaki' else f'suv_fixed_{dye.name}'
    compare(fixed_stem, fixed, texture.paint_pixel(dye))
    compare('suv_mer', fixed, material.mer_pixel(dye))
khaki = palette.BODY_PAINTS[0]
compare(f'suv_{material.RELIEF_KIND}', fixed, material.relief_pixel(material.RELIEF_KIND))

base_pixel = texture.paint_pixel(khaki)
lit_pixel = texture.lit_pixel(khaki)

def old_lit(x, y):
    rgb = lit_pixel(x, y) if texture.is_lit(x, y) else base_pixel(x, y)[:3]
    alpha = base_pixel(x, y)[3]
    return (*rgb, 0 if texture.is_lit(x, y) else alpha or 255)

compare('suv_lit', lit, old_lit)
compare('suv_lit_mer', lit, lambda x, y: (0, 255 if texture.is_lit(x, y) else 0, 255, 255))
print(json.dumps({'dyes': len(palette.BODY_PAINTS), 'assemblies': suv.ASSEMBLIES}))
`,
    ],
    { encoding: "utf8" },
  );
  expect(JSON.parse(report)).toEqual({
    dyes: 16,
    assemblies: { hull_turns: 4 },
  });
}, 30_000);
