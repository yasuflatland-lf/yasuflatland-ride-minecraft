import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = async (script: string) =>
  JSON.parse(
    await python.run(`import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
regions = load_tool('suv_regions')
atlas = load_tool('region_atlas')
passes = load_tool('atlas_passes')
def pack(pixels, width, height, faces):
    # faces: (bone, u, v, w, h) in atlas texels
    bones = {}
    for bone, u, v, w, h in faces:
        face = atlas.RegionFace({'uv': [u, v], 'uv_size': [w, h]}, 'r')
        bones.setdefault(bone, {'name': bone, 'cubes': []})['cubes'].append({'uv': {'north': face}})
    geometry = {'minecraft:geometry': [{'bones': list(bones.values())}]}
    return passes.AtlasPass(geometry, atlas.Layout((), (width, height), {}), bytes(pixels))
${script}`),
  );

const texel = fc.tuple(
  fc.integer({ min: 0, max: 255 }),
  fc.integer({ min: 0, max: 255 }),
  fc.integer({ min: 0, max: 255 }),
  fc.integer({ min: 0, max: 255 }),
);

it("cuts alpha-tested texels at 128, keeps colour where solid, and leaves exempt faces alone", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(texel, { minLength: 8, maxLength: 8 }),
      async (texels) => {
        // An 8 by 1 atlas: texels 0-3 belong to the body, 4-7 to a glass bone.
        const result =
          await run(`pixels = bytes(sum(${JSON.stringify(texels)}, []))
packed = pack(pixels, 8, 1, [('body', 0, 0, 4, 1), ('window_door_fl', 4, 0, 4, 1)])
out = regions.binarize_alpha(packed, ('window_door_*', 'glow_*'))
print(json.dumps([list(out.pixels), out.geometry == packed.geometry, out.layout is packed.layout]))`);
        const [pixels, sameGeometry, sameLayout] = result as [
          number[],
          boolean,
          boolean,
        ];
        expect(sameGeometry && sameLayout).toBe(true);
        for (let i = 0; i < 8; i++) {
          const before = texels[i] as number[];
          const alpha = before[3] as number;
          const after = pixels.slice(i * 4, i * 4 + 4);
          if (i >= 4 || alpha === 0) {
            expect(after).toEqual(before);
          } else if (alpha >= 128) {
            expect(after).toEqual([before[0], before[1], before[2], 255]);
          } else {
            expect(after).toEqual([0, 0, 0, 0]);
          }
        }
      },
    ),
    { numRuns: 25 },
  );
});

it("refuses a texel sampled by both an exempt and an alpha-tested face", async () => {
  expect(
    await run(`packed = pack(bytes(8), 2, 1, [('body', 0, 0, 2, 1), ('glow_rear', 1, 0, 1, 1)])
try:
    regions.binarize_alpha(packed, ('glow_*',))
    print(json.dumps('accepted'))
except ValueError as error:
    print(json.dumps(str(error)))`),
  ).toContain("sampled by both");
});

it("ships binary alpha-test atlases for the fixed pass and every paint dye, with everything else unchanged", async () => {
  const report = await run(`
import fnmatch
gen = load_tool('gen_suv')
raw_passes = {}
real = regions.binarize_alpha
def identity(packed, exempt):
    raw_passes[len(raw_passes)] = packed
    return packed
regions.binarize_alpha = identity
raw = gen._build_assets()
regions.binarize_alpha = real
cut = gen._build_assets()
def exempt_texels(packed):
    texels = set()
    for bone in packed.geometry['minecraft:geometry'][0]['bones']:
        if any(fnmatch.fnmatchcase(bone['name'], p) for p in gen.NOT_ALPHA_TESTED_BONES):
            for cube in bone.get('cubes', ()):
                for face in cube['uv'].values():
                    r = atlas.UvRect.of(face).texels()
                    texels.update((x, y) for y in range(r.y0, r.y1) for x in range(r.x0, r.x1))
    return texels
def compare(before, after):
    width = before.layout.size[0]
    exempt = exempt_texels(before)
    bad = changed_exempt = bad_colour = 0
    for k in range(len(before.pixels) // 4):
        b, a = before.pixels[4 * k:4 * k + 4], after.pixels[4 * k:4 * k + 4]
        if (k % width, k // width) in exempt:
            changed_exempt += b != a
        else:
            bad += a[3] not in (0, 255)
            bad_colour += b[3] >= 128 and b[:3] != a[:3]
    return [bad, changed_exempt, bad_colour, len(exempt)]
fixed = compare(raw.model.fixed, cut.model.fixed)
paint = compare(raw.model.paint, cut.model.paint)
dyes = []
exempt_paint = exempt_texels(cut.model.paint)
for variant in cut.model.paint_variants:
    alphas = variant.color[3::4]
    dyes.append(sum(a not in (0, 255) for a in alphas))
print(json.dumps({
    'fixed': fixed, 'paint': paint, 'dye_partial_texels': dyes,
    'exempt_paint': len(exempt_paint),
    'lit_same': raw.model.lit.pixels == cut.model.lit.pixels and raw.lit_mer == cut.lit_mer,
    'geometry_same': all(a.geometry == b.geometry and a.layout.size == b.layout.size
                         for a, b in zip((raw.model.fixed, raw.model.paint, raw.model.lit),
                                         (cut.model.fixed, cut.model.paint, cut.model.lit))),
    'companions_same': raw.model.fixed_mer == cut.model.fixed_mer and raw.relief == cut.relief,
    'culls_same': raw.culls == cut.culls,
    'decoded_same': (sum(len(v.color) for v in raw.model.paint_variants)
                     == sum(len(v.color) for v in cut.model.paint_variants)),
}))`);
  const r = report as {
    fixed: number[];
    paint: number[];
    dye_partial_texels: number[];
    exempt_paint: number;
    lit_same: boolean;
    geometry_same: boolean;
    companions_same: boolean;
    culls_same: boolean;
    decoded_same: boolean;
  };
  // [partial-alpha alpha-test texels, exempt texels changed, solid texels recoloured, exempt texel count]
  expect(r.fixed.slice(0, 3)).toEqual([0, 0, 0]);
  expect(r.paint.slice(0, 3)).toEqual([0, 0, 0]);
  expect(r.fixed[3]).toBeGreaterThan(0);
  expect(r.exempt_paint).toBe(0);
  expect(r.dye_partial_texels).toEqual(Array(16).fill(0));
  expect(r.lit_same).toBe(true);
  expect(r.geometry_same).toBe(true);
  expect(r.companions_same).toBe(true);
  expect(r.culls_same).toBe(true);
  expect(r.decoded_same).toBe(true);
}, 240_000);
