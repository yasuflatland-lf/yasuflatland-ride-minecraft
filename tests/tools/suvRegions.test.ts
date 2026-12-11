import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const SHIPPED_SUV_DECODED_BYTES = 735_744;
// Measured at 4 texels per model pixel. It is 5.77 times the shipped SUV, so the
// series budget is still open (#2662); this guard stops the snapshot growing.
const SNAPSHOT_DECODED_BYTES = 4_248_816;
const python = startPythonWorker();
afterAll(() => python.close());

const run = async (script: string) =>
  JSON.parse(
    await python.run(`import json, sys
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
sys.path.insert(0, 'tools')
from tool_loader import load_tool
regions = load_tool('suv_regions')
snapshot = load_tool('suv_snapshot')
atlas = load_tool('region_atlas')
preview = load_tool('render_preview')
palette = load_tool('suv_palette')
def build(part, cubes, limit=1024):
    rules = regions.atlas_passes.AtlasRules(2, limit, lambda r: r.material, atlas.render_atlas, atlas.audit)
    return regions.build_atlases(part, cubes, rules)
${script}`),
  );

it("box filters RGBA without ever increasing either dimension", async () => {
  const side = fc.integer({ min: 1, max: 16 });
  await fc.assert(
    fc.asyncProperty(
      fc.tuple(side, side),
      fc.tuple(side, side),
      fc.integer({ min: 0, max: 255 }),
      async ([w, h], [targetW, targetH], alpha) => {
        expect(
          await run(`with TemporaryDirectory() as directory:
    path = Path(directory) / 'region.png'
    preview.write_png(path, ${w}, ${h}, bytes((83, 29, 141, ${alpha})) * ${w * h})
    image = regions.resample_region(path, (${targetW / 4}, ${targetH / 4}))
print(json.dumps([image.width, image.height, sorted(set(image.pixels[3::4]))]))`),
        ).toEqual([Math.min(w, targetW), Math.min(h, targetH), [alpha]]);
      },
    ),
    { numRuns: 30 },
  );
});

it("preserves partial alpha without bleeding RGB from transparent pixels", async () => {
  expect(
    await run(`with TemporaryDirectory() as directory:
    path = Path(directory) / 'region.png'
    preview.write_png(path, 2, 1, bytes((200, 30, 50, 255, 0, 255, 0, 0)))
    image = regions.resample_region(path, (0.25, 0.25))
print(json.dumps(list(image.pixels)))`),
  ).toEqual([200, 30, 50, 128]);
});

it("shares region rectangles and preserves mirrored face sampling", async () => {
  expect(
    await run(`dye = regions.SPIKE_PAINT.to_bytes(3, 'big')
a, b = dye + bytes([255]), dye + bytes([88])
face = snapshot.SnapshotFace('pz', 0xffffff, 0.45, 0.15, 0, 1, True, 0, 'a', None)
matrix = (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
def cube(index, image):
    return snapshot.SnapshotCube(index, 'body', (), (0.5, 0.25, 1), matrix, (face._replace(map=image),))
cubes = [cube(0, 'a'), cube(1, 'a'), cube(2, 'b')]
with TemporaryDirectory() as directory:
    root = Path(directory)
    (root / 'regions').mkdir()
    for name, pixels in (('a', a+b), ('b', b+a)):
        preview.write_png(root / 'regions' / f'{name}.png', 2, 1, pixels)
    with patch.object(snapshot, 'TEMPLATE_DIR', root):
        packed = build(regions.plan(cubes).paint, cubes)
quads = [cube['uv']['south'] for cube in packed.geometry['minecraft:geometry'][0]['bones'][0]['cubes']]
rects = [atlas.UvRect.of(quad).texels() for quad in quads]
slots = {(packed.layout.placement(region.name).x, packed.layout.placement(region.name).y)
         for region in packed.layout.regions}
print(json.dumps([len(slots), rects[0] == rects[1] == rects[2], [q['uv_size'] for q in quads]]))`),
  ).toEqual([
    1,
    true,
    [
      [2, 1],
      [2, 1],
      [-2, 1],
    ],
  ]);
});

it("drops clear fixed faces and keeps every lamp or glow cube face", async () => {
  expect(
    await run(`face = snapshot.SnapshotFace('pz', 0x112233, 0.45, 0.25, 0, 0, True, 0, None, None)
other = face._replace(face='nz', opacity=1)
matrix = (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
cubes = [snapshot.SnapshotCube(i, bone, (), (1, 1, 1), matrix, (face, rear))
         for i, (bone, rear) in enumerate((
             ('body', other), ('headlights', other), ('tail_lights', other),
             ('effect', other._replace(emissive=0x223344))))]
plan = regions.plan(cubes)
def faces(part):
    bones = build(part, cubes).geometry['minecraft:geometry'][0]['bones']
    return {bone['name']: [list(cube['uv']) for cube in bone['cubes']] for bone in bones}
print(json.dumps([faces(plan.fixed), faces(plan.lit), list(vars(regions.swatch_of(other).mer).values())]))`),
  ).toEqual([
    { body: [["north"]], headlights: [], tail_lights: [], effect: [] },
    {
      body: [],
      headlights: [["south", "north"]],
      tail_lights: [["south", "north"]],
      effect: [["south", "north"]],
    },
    [64, 0, 115],
  ]);
});

interface SnapshotReport {
  fixed: [number, number];
  paint: [number, number];
  lit: [number, number];
  decodedBytes: number;
  shippedBytes: number;
  dyes: number;
}

describe("frozen SUV snapshot", () => {
  let report: SnapshotReport;

  beforeAll(async () => {
    report = await run(`cubes = snapshot.load().cubes
plan = regions.plan(cubes)
fixed, paint, lit = [build(part, cubes, limit)
                     for part, limit in zip((plan.fixed, plan.paint, plan.lit), (1024, 512, 2048))]
swatches = {regions.swatch_of(face) for cube in cubes for face in cube.faces if face and not face.map}
assert len(swatches) == 44
dye_rgb = regions.SPIKE_PAINT.to_bytes(3, 'big')
mapped = {face.map for cube in cubes for face in cube.faces if face and face.map}
matched = set()
for name in mapped:
    path = snapshot.TEMPLATE_DIR / 'regions' / f'{name}.png'
    _, _, pixels = preview.read_png_bytes(path)
    if any(pixels[i:i+3] == dye_rgb and pixels[i+3] for i in range(0, len(pixels), 4)):
        matched.add(name)
sides = ('north', 'south', 'west', 'east', 'up', 'down')
for index, cube in enumerate(cubes):
    lamp = any((index, side) in plan.lit.faces for side in sides)
    paint_expected = 0 if lamp else sum((f.map in matched if f.map else f.color == regions.SPIKE_PAINT)
                                        for f in cube.faces if f)
    assert paint_expected == sum((index, side) in plan.paint.faces for side in sides)
variants = [plan.paint.paint_pixels(paint, dye) for dye in palette.BODY_PAINTS]
paint_texels = 0
for i in range(0, len(paint.pixels), 4):
    original = paint.pixels[i:i+4]
    if original[3]:
        assert original[:3] == dye_rgb
        paint_texels += 1
    for dye, pixels in zip(palette.BODY_PAINTS, variants, strict=True):
        expected = (*dye.body, original[3]) if original[3] else tuple(original)
        assert tuple(pixels[i:i+4]) == expected
assert paint_texels > 0
companions = [plan.fixed.mer_pixels(fixed), plan.lit.mer_pixels(lit)]
assert len(companions[0]) == len(fixed.pixels) and len(companions[1]) == len(lit.pixels)
assert plan.paint.mer_pixels(paint) == regions.mer.DIELECTRIC_PAINT
files = [fixed.pixels, lit.pixels, *companions, *set(variants)]
shipped = Path('packs/yasu_ride_rp/textures/entity/yasu_ride').glob('suv*.png')
print(json.dumps(dict(fixed=fixed.layout.size, paint=paint.layout.size, lit=lit.layout.size,
                      decodedBytes=sum(map(len, files)), dyes=len(set(variants)),
                      shippedBytes=sum(len(preview.read_png_bytes(path)[2]) for path in shipped))))`);
  }, 600_000);

  it("packs the snapshot with 16 distinct dyes and within the atlas side limits", () => {
    expect(report.dyes).toBe(16);
    expect(Math.max(...report.fixed)).toBeLessThanOrEqual(1024);
    expect(report.paint[0]).toBeLessThanOrEqual(512);
    expect(report.paint[1]).toBeLessThanOrEqual(256);
    expect(Math.max(...report.lit)).toBeLessThanOrEqual(2048);
  });

  it("keeps the decoded texture bytes, companions included, at the recorded measurement", () => {
    expect(report.shippedBytes).toBe(SHIPPED_SUV_DECODED_BYTES);
    expect(report.decodedBytes).toBeLessThanOrEqual(SNAPSHOT_DECODED_BYTES);
  });
});
