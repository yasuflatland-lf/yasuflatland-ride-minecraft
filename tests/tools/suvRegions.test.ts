import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const SHIPPED_SUV_DECODED_BYTES = 735_744;
// Measured at 4 texels per model pixel with the material tint applied. At 15.98
// times the shipped SUV, the snapshot still exceeds the series budget (#2662).
const SNAPSHOT_DECODED_BYTES = 11_754_544;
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
matrix = (1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)
mapped_face = snapshot.SnapshotFace('pz', 0xffffff, 0.45, 0.15, 0, 1, True, 0, 'a', None)
def cube_with_faces(*faces, size=(2, 3, 4), bone='body', transform=matrix):
    return snapshot.SnapshotCube(0, bone, (), size, transform, faces)
def write_region(root, name, width, height, pixels):
    directory = root / 'regions'
    directory.mkdir(exist_ok=True)
    preview.write_png(directory / f'{name}.png', width, height, bytes(pixels))
def read_sample(part, side, index=0):
    region = part.samples[part.faces[index, side]].region
    return [region.pixel(x, y) for y in range(region.height) for x in range(region.width)]
def packed_pixel(packed, x, y):
    start = (y * packed.layout.size[0] + x) * 4
    return packed.pixels[start:start + 4]
def build(part, cubes, limit=1024):
    rules = regions.atlas_passes.AtlasRules(2, limit, lambda r: r.material, atlas.render_atlas, atlas.audit)
    return regions.build_atlases(part, cubes, rules)
${script}`),
  );

it("caps resampling dimensions at the source size", async () => {
  expect(
    await run(`with TemporaryDirectory() as directory:
    path = Path(directory) / 'region.png'
    preview.write_png(path, 5, 3, bytes((83, 29, 141, 255)) * 15)
    image = regions.resample_region(path, (2, 0.5))
print(json.dumps([image.width, image.height]))`),
  ).toEqual([5, 2]);
});

it("matches a float overlap reference for non-uniform RGBA images", async () => {
  const side = fc.integer({ min: 1, max: 12 });
  const byte = fc.integer({ min: 0, max: 255 });
  const pixel = fc
    .tuple(byte, byte, byte, fc.oneof(byte, fc.constant(0), fc.constant(255)))
    .map(([r, g, b, a]) => (a === 0 ? [0, 0, 0, 0] : [r, g, b, a]));
  const imageCase = fc.tuple(side, side).chain(([w, h]) =>
    fc.tuple(
      fc.constant(w),
      fc.constant(h),
      fc.integer({ min: 1, max: w }),
      fc.integer({ min: 1, max: h }),
      fc
        .array(pixel, { minLength: w * h, maxLength: w * h })
        .filter(
          ([first, ...rest]) =>
            first !== undefined &&
            (rest.length === 0 ||
              rest.some((p) => p.some((channel, i) => channel !== first[i]))),
        ),
    ),
  );
  await fc.assert(
    fc.asyncProperty(
      fc.array(imageCase, { minLength: 8, maxLength: 8 }),
      async (cases) => {
        expect(
          await run(`def overlap(start, end, cell):
    return max(0, min(end, cell + 1) - max(start, cell))
def reference(w, h, tw, th, pixels, tx, ty):
    area = alpha = 0.0
    rgb = [0.0, 0.0, 0.0]
    for y in range(h):
        for x in range(w):
            weight = overlap(tx * w / tw, (tx + 1) * w / tw, x) * overlap(ty * h / th, (ty + 1) * h / th, y)
            pixel = pixels[y * w + x]
            coverage = weight * pixel[3]
            area += weight
            alpha += coverage
            for i in range(3):
                rgb[i] += pixel[i] * coverage
    return [*(round(value / alpha) if alpha else 0 for value in rgb), round(alpha / area)]
with TemporaryDirectory() as directory:
    path = Path(directory) / 'region.png'
    for w, h, tw, th, pixels in ${JSON.stringify(cases)}:
        preview.write_png(path, w, h, bytes(channel for pixel in pixels for channel in pixel))
        image = regions.resample_region(path, (tw / 4, th / 4))
        assert (image.width, image.height) == (tw, th)
        for ty in range(th):
            for tx in range(tw):
                start = (ty * tw + tx) * 4
                actual = list(image.pixels[start:start + 4])
                expected = reference(w, h, tw, th, pixels, tx, ty)
                assert all(abs(a - b) <= 1 for a, b in zip(actual, expected)), (tx, ty, actual, expected)
print(json.dumps(True))`),
        ).toBe(true);
      },
    ),
    { numRuns: 18 },
  );
});

it("conserves positive overlap weights for every box span", async () => {
  const pair = fc
    .integer({ min: 1, max: 1024 })
    .chain((source) =>
      fc.tuple(fc.constant(source), fc.integer({ min: 1, max: source })),
    );
  await fc.assert(
    fc.asyncProperty(
      fc.array(pair, { minLength: 8, maxLength: 8 }),
      async (pairs) => {
        expect(
          await run(`for source, target in ${JSON.stringify(pairs)}:
    spans = list(regions._box_spans(source, target))
    assert len(spans) == target
    assert all(weight > 0 for span in spans for _, weight in span)
    totals = [sum(weight for _, weight in span) for span in spans]
    assert totals == [source] * target
    assert sum(totals) == source * target
print(json.dumps(True))`),
        ).toBe(true);
      },
    ),
    { numRuns: 18 },
  );
});

it("uses asymmetric box overlaps in source order on both axes", async () => {
  expect(
    await run(`pixels = bytes((30, 0, 0, 255, 60, 0, 0, 255, 90, 0, 0, 255))
print(json.dumps([
    list(regions._box_filter(regions.Image(3, 1, pixels), (2, 1)).pixels[::4]),
    list(regions._box_filter(regions.Image(1, 3, pixels), (1, 2)).pixels[::4]),
]))`),
  ).toEqual([
    [40, 80],
    [40, 80],
  ]);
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

it("maps each spike face to its Bedrock side with positive, unmirrored UVs", async () => {
  expect(
    await run(`sides = {
    'px': ('east', [16, 12]), 'nx': ('west', [16, 12]),
    'py': ('up', [8, 16]), 'ny': ('down', [8, 16]),
    'pz': ('south', [8, 12]), 'nz': ('north', [8, 12]),
}
# The first rows and columns round to the same texels at both sampled densities.
reds = [20, 21, 19, 23, *range(40, 52)]
greens = [30, 32, 33, *range(60, 73)]
def texel(x, y):
    return bytes((reds[x], greens[y], 170, 255))
with TemporaryDirectory() as directory:
    root = Path(directory)
    write_region(root, 'a', 16, 16, b''.join(texel(x, y) for y in range(16) for x in range(16)))
    with patch.object(snapshot, 'TEMPLATE_DIR', root):
        for spike, (side, size) in sides.items():
            cube = cube_with_faces(mapped_face._replace(face=spike), transform=(*matrix[:12], 5, 0, 0, 1))
            # ADR 0259 puts east at minimum X, where the reflected spike +X plane lands.
            origin_x = snapshot.to_game_cube(cube)['origin'][0]
            assert origin_x == -(cube.matrix[12] + cube.size[0] / 2) < 0
            fixed = regions.plan([cube]).fixed
            assert set(fixed.faces) == {(0, side)}
            packed = build(fixed, [cube])
            uv = packed.geometry['minecraft:geometry'][0]['bones'][0]['cubes'][0]['uv']
            point = packed.layout.placement(fixed.faces[0, side])
            assert list(uv) == [side]
            assert uv[side]['uv'] == [point.x, point.y]
            assert uv[side]['uv_size'] == size, (spike, uv)
            for x, y in ((0, 0), (1, 0), (0, 1)):
                assert packed_pixel(packed, point.x + x, point.y + y) == texel(x, y), (spike, x, y)
print(json.dumps(True))`),
  ).toBe(true);
});

function multiplySrgb(texel: number, tint: number) {
  const decode = (byte: number) => {
    const value = byte / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const product = decode(texel) * decode(tint);
  return Math.round(
    255 *
      (product <= 0.0031308
        ? 12.92 * product
        : 1.055 * product ** (1 / 2.4) - 0.055),
  );
}

it("multiplies mapped RGB in linear space in both fixed and lit passes", async () => {
  const grey = multiplySrgb(128, 128);
  expect(
    await run(`white = regions.Image(1, 1, bytes((255, 255, 255, 255)))
assert regions._tint(white, 0xffffff, 1) is white
for channel in range(256):
    result = regions._tint(white, channel * 0x010101, 1)
    assert result.pixels == bytes((channel, channel, channel, 255)), channel
with TemporaryDirectory() as directory:
    root = Path(directory)
    write_region(root, 'a', 2, 2, white.pixels * 4)
    write_region(root, 'b', 1, 1, (128, 128, 128, 255))
    dark = mapped_face._replace(color=0x232629)
    grey = mapped_face._replace(face='nz', color=0x808080, map='b')
    with patch.object(snapshot, 'TEMPLATE_DIR', root):
        plan = regions.plan([cube_with_faces(dark, grey), cube_with_faces(dark, grey, bone='headlights')])
assert read_sample(plan.fixed, 'south') == [(0x23, 0x26, 0x29, 255)] * 4
assert read_sample(plan.fixed, 'north') == [(${grey}, ${grey}, ${grey}, 255)]
assert read_sample(plan.lit, 'south', 1) == read_sample(plan.fixed, 'south')
assert read_sample(plan.lit, 'north', 1) == read_sample(plan.fixed, 'north')
print(json.dumps(True))`),
  ).toBe(true);
});

it("bakes glass opacity and keeps distinct mapped materials separate", async () => {
  expect(
    await run(`with TemporaryDirectory() as directory:
    root = Path(directory)
    write_region(root, 'a', 3, 1, (255, 255, 255, 255, 255, 255, 255, 0, 255, 255, 255, 39))
    glass = mapped_face._replace(opacity=0.32, alpha_test=0.5)
    faces = (
        glass, glass._replace(face='nz', color=0x232629),
        glass._replace(face='px', opacity=1), glass._replace(face='nx', opacity=0.321),
        glass._replace(face='py', transparent=False, alpha_test=0),
    )
    with patch.object(snapshot, 'TEMPLATE_DIR', root):
        fixed = regions.plan([cube_with_faces(*faces)]).fixed
assert len(set(fixed.faces.values())) == 4
assert fixed.faces[0, 'south'] == fixed.faces[0, 'up']
print(json.dumps([read_sample(fixed, side) for side in ('south', 'north', 'east', 'west')]))`),
  ).toEqual([
    [
      [255, 255, 255, 82],
      [255, 255, 255, 0],
      [255, 255, 255, 12],
    ],
    [
      [35, 38, 41, 82],
      [35, 38, 41, 0],
      [35, 38, 41, 12],
    ],
    [
      [255, 255, 255, 255],
      [255, 255, 255, 0],
      [255, 255, 255, 39],
    ],
    [
      [255, 255, 255, 82],
      [255, 255, 255, 0],
      [255, 255, 255, 13],
    ],
  ]);
});

it("routes white body-colour texels to paint and dark texels to fixed", async () => {
  const dark = [
    multiplySrgb(52, 127),
    multiplySrgb(62, 151),
    multiplySrgb(69, 166),
  ];
  expect(
    await run(`with TemporaryDirectory() as directory:
    root = Path(directory)
    write_region(root, 'a', 2, 2, bytes((255, 255, 255, 255)) * 4)
    write_region(root, 'b', 1, 1, (52, 62, 69, 255))
    body = mapped_face._replace(color=0x7f97a6)
    cubes = [cube_with_faces(body, body._replace(face='nz', map='b'))]
    with patch.object(snapshot, 'TEMPLATE_DIR', root):
        plan = regions.plan(cubes)
assert set(plan.paint.faces) == {(0, 'south')}
assert set(plan.fixed.faces) == {(0, 'north')}
assert read_sample(plan.paint, 'south') == [(127, 151, 166, 255)] * 4
assert read_sample(plan.fixed, 'north') == [(*${JSON.stringify(dark)}, 255)]
packed = build(plan.paint, cubes)
dye = palette.BODY_PAINTS[0]
dyed = packed._replace(pixels=plan.paint.paint_pixels(packed, dye))
region, = packed.layout.regions
point = packed.layout.placement(region.name)
for y in range(2):
    for x in range(2):
        assert packed_pixel(dyed, point.x + x, point.y + y) == bytes((*dye.body, 255))
print(json.dumps(True))`),
  ).toBe(true);
});

it("recolours near-dye edge texels while preserving their coverage", async () => {
  expect(
    await run(`exact = (127, 151, 166, 255)
edge = (128, 151, 167, 248)
other = (120, 151, 166, 255)
clear = (0, 0, 0, 0)
with TemporaryDirectory() as directory:
    root = Path(directory)
    write_region(root, 'a', 3, 1, exact + edge + other)
    cubes = [cube_with_faces(mapped_face)]
    with patch.object(snapshot, 'TEMPLATE_DIR', root):
        plan = regions.plan(cubes)
assert read_sample(plan.paint, 'south') == [exact, (127, 151, 166, 248), clear]
assert read_sample(plan.fixed, 'south') == [clear, clear, other]
packed = build(plan.paint, cubes)
dye = palette.BODY_PAINTS[0]
dyed = packed._replace(pixels=plan.paint.paint_pixels(packed, dye))
region, = packed.layout.regions
point = packed.layout.placement(region.name)
assert packed_pixel(dyed, point.x, point.y) == bytes((*dye.body, 255))
assert packed_pixel(dyed, point.x + 1, point.y) == bytes((*dye.body, 248))
assert packed_pixel(dyed, point.x + 2, point.y) == bytes(clear)
print(json.dumps(True))`),
  ).toBe(true);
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
  paintCandidates: number;
  missingPaint: string[];
  translucentFaces: number;
  invalidAlpha: string[];
  missingVisible: string[];
  lampFaces: number;
  invalidLamp: string[];
  companionsMatch: boolean[];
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
dye_rgb = (127, 151, 166)
mapped = {face.map for cube in cubes for face in cube.faces if face and face.map}
source_regions = {
    name: preview.read_png_bytes(snapshot.TEMPLATE_DIR / 'regions' / f'{name}.png')[2]
    for name in mapped
}
white_maps = {
    name for name, pixels in source_regions.items()
    if any(pixels[i:i + 4] == bytes((255, 255, 255, 255)) for i in range(0, len(pixels), 4))
}
max_alpha = {name: max(pixels[3::4]) for name, pixels in source_regions.items()}
sides = {'px': 'east', 'nx': 'west', 'py': 'up', 'ny': 'down', 'pz': 'south', 'nz': 'north'}
paint_candidates = translucent_faces = lamp_faces = 0
missing_paint, invalid_alpha, missing_visible, invalid_lamp = [], [], [], []
for index, cube in enumerate(cubes):
    lamp = (cube.bone in ('headlights', 'tail_lights', 'glow') or cube.bone.startswith('glow_')
            or any(face and face.emissive for face in cube.faces))
    for face in cube.faces:
        if face is None:
            continue
        key = (index, sides[face.face])
        label = f'{cube.bone}[{index}].{face.face}'
        if face.color == 0x7f97a6 and (face.map in white_maps or (face.map is None and not lamp)):
            paint_candidates += 1
            if key not in plan.paint.faces:
                missing_paint.append(label)
        source_alpha = max_alpha[face.map] if face.map else 255
        visible = round(face.opacity * source_alpha) > 0 if face.map else face.opacity > 0
        if visible and face.map and face.opacity < 1:
            translucent_faces += 1
            part = plan.lit if lamp else plan.fixed
            name = part.faces.get(key)
            alphas = [pixel[3] for pixel in read_sample(part, key[1], index)] if name is not None else [0]
            if not 0 < max(alphas) < 255:
                invalid_alpha.append(label)
        if visible and not any(key in part.faces for part in (plan.fixed, plan.paint, plan.lit)):
            missing_visible.append(label)
        if lamp:
            lamp_faces += 1
            if key not in plan.lit.faces or key in plan.fixed.faces or key in plan.paint.faces:
                invalid_lamp.append(label)
variants = [plan.paint.paint_pixels(paint, dye) for dye in palette.BODY_PAINTS]
paint_texels = 0
for i in range(0, len(paint.pixels), 4):
    original = paint.pixels[i:i+4]
    if original[3]:
        assert all(abs(a - b) <= regions.DYE_TOLERANCE for a, b in zip(original[:3], dye_rgb))
        paint_texels += 1
    for dye, pixels in zip(palette.BODY_PAINTS, variants, strict=True):
        expected = (*dye.body, original[3]) if original[3] else tuple(original)
        assert tuple(pixels[i:i+4]) == expected
assert paint_texels > 0
companions = [plan.fixed.mer_pixels(fixed), plan.lit.mer_pixels(lit)]
assert len(companions[0]) == len(fixed.pixels) and len(companions[1]) == len(lit.pixels)
assert plan.paint.mer_pixels(paint) == regions.mer.DIELECTRIC_PAINT
def companion_matches(part, packed, pixels, require_finish):
    off = regions.mer.MER_OFF.rgba()
    region = next(r for r in packed.layout.regions if not require_finish or part.samples[r.name].finish.rgba() != off)
    expected = bytes(part.samples[region.name].finish.rgba())
    point = packed.layout.placement(region.name)
    companion = packed._replace(pixels=pixels)
    rectangle_matches = all(
        packed_pixel(companion, x, y) == expected
        for y in range(point.y, point.y + region.height)
        for x in range(point.x, point.x + region.width)
    )
    placements = [(r, packed.layout.placement(r.name)) for r in packed.layout.regions]
    width, height = packed.layout.size
    x, y = next(
        (x, y) for y in range(height) for x in range(width)
        if not any(p.x <= x < p.x + r.width and p.y <= y < p.y + r.height for r, p in placements)
    )
    return rectangle_matches and packed_pixel(companion, x, y) == bytes(off)
files = [fixed.pixels, lit.pixels, *companions, *set(variants)]
shipped = Path('packs/yasu_ride_rp/textures/entity/yasu_ride').glob('suv*.png')
print(json.dumps(dict(fixed=fixed.layout.size, paint=paint.layout.size, lit=lit.layout.size,
                      decodedBytes=sum(map(len, files)), dyes=len(set(variants)),
                      paintCandidates=paint_candidates, missingPaint=missing_paint,
                      translucentFaces=translucent_faces, invalidAlpha=invalid_alpha,
                      missingVisible=missing_visible, lampFaces=lamp_faces, invalidLamp=invalid_lamp,
                      companionsMatch=[
                          companion_matches(plan.fixed, fixed, companions[0], True),
                          companion_matches(plan.lit, lit, companions[1], False),
                      ],
                      shippedBytes=sum(len(preview.read_png_bytes(path)[2]) for path in shipped))))`);
  }, 600_000);

  it("packs the snapshot with 16 distinct dyes and within the atlas side limits", () => {
    expect(report.dyes).toBe(16);
    expect(Math.max(...report.fixed)).toBeLessThanOrEqual(1024);
    expect(Math.max(...report.paint)).toBeLessThanOrEqual(512);
    expect(Math.max(...report.lit)).toBeLessThanOrEqual(2048);
  });

  it("routes white body-colour maps and flat body-colour faces to paint", () => {
    expect(report.paintCandidates).toBeGreaterThan(0);
    expect(report.missingPaint).toEqual([]);
  });

  it("preserves partial alpha on visible translucent mapped faces", () => {
    expect(report.translucentFaces).toBeGreaterThan(0);
    expect(report.invalidAlpha).toEqual([]);
  });

  it("routes every visible face and keeps lamp and glow cubes exclusively lit", () => {
    expect(report.missingVisible).toEqual([]);
    expect(report.lampFaces).toBeGreaterThan(0);
    expect(report.invalidLamp).toEqual([]);
  });

  it("fills fixed and lit MER rectangles with their finishes and unused texels with MER_OFF", () => {
    expect(report.companionsMatch).toEqual([true, true]);
  });

  it("keeps the decoded texture bytes, companions included, at the recorded measurement", () => {
    expect(report.shippedBytes).toBe(SHIPPED_SUV_DECODED_BYTES);
    expect(report.decodedBytes).toBeLessThanOrEqual(SNAPSHOT_DECODED_BYTES);
  });
});
