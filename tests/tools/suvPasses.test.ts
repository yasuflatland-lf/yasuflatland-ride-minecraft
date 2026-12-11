import { execFileSync } from "node:child_process";
import { it } from "vitest";

it("exports matching SUV geometry and sampled textures for the fixed, paint and lit passes", () => {
  execFileSync("python3", [
    "-I",
    "-c",
    `
import json, sys
from pathlib import Path
sys.path.insert(0, 'tools')
from tool_loader import load_tool
suv = load_tool('gen_suv')
model = suv.build()
rp = Path('packs/yasu_ride_rp')
textures = rp / 'textures/entity/yasu_ride'
read_png = load_tool('render_preview').read_png_bytes
names = None
for stem, color, packed in (
    ('suv', 'suv_fixed', model.fixed),
    ('suv_paint', 'suv', model.paint),
    ('suv_lit', 'suv_lit', model.lit),
):
    shipped = json.loads((rp / f'models/entity/yasu_ride/{stem}.geo.json').read_text())
    assert shipped == packed.geometry
    metadata = [{k: v for k, v in bone.items() if k != 'cubes'}
                for bone in shipped['minecraft:geometry'][0]['bones']]
    assert names is None or names == metadata
    names = metadata
    width, height, rgba = read_png(textures / f'{color}.png')
    assert (width, height) == packed.layout.size
    if stem != 'suv_paint':
        assert rgba == packed.pixels
    for bone in shipped['minecraft:geometry'][0]['bones']:
        if stem == 'suv_lit' and bone.get('cubes'):
            assert bone['name'] in ('headlights', 'tail_lights')
assert len(model.paint_variants) == 16
assert len({variant.color for variant in model.paint_variants}) == 16
for variant in model.paint_variants:
    assert read_png(textures / f'{variant.name}.png')[2] == variant.color
assert read_png(textures / 'suv_mer.png')[2] == model.fixed_mer
assert model.assemblies == {'arc': 30}
`,
  ]);
}, 180_000);
