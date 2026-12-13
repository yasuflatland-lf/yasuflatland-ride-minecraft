import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const preview = async (body: string) =>
  JSON.parse(
    await python.run(`
import json, sys
from pathlib import Path
from tempfile import TemporaryDirectory
sys.path.insert(0, 'tools')
import render_preview as r

def layer(rp, name, shading, z, *pixels, plate=False, height=1):
    width = len(pixels) // height
    cube = {"origin": [0, 0, z], "size": [width, height, 1],
            "uv": {"north": {"uv": [0, 0], "uv_size": [width, height]}}}
    if plate:
        cube["uv"]["south"] = {"uv": [width, 0], "uv_size": [-width, height]}
    geo = {"description": {"texture_width": width, "texture_height": height},
           "bones": [{"name": "body", "cubes": [cube]}]}
    paths = r.PassLayer(f"{name}.geo.json", f"{name}.png", shading)
    (rp / paths.geometry).write_text(json.dumps({"minecraft:geometry": [geo]}))
    r.write_png(rp / paths.texture, width, height, bytes(channel for pixel in pixels for channel in pixel))
    return paths

def pixel(model, lamps=False):
    def project(quad):
        return [(-x * r.SUPERSAMPLE, y * r.SUPERSAMPLE, 1 / (1 + z)) for x, y, z in quad]
    opaque, glass = model.collect({"lamps": lamps, "dusk": False})
    return list(r.rasterize(opaque, [], project, 1, 1, bloom={}, see_through=glass))

${body}
`),
  );

it("blends a glass cube over an opaque cube and clips glass behind it", async () => {
  expect(
    await preview(`
with TemporaryDirectory() as path:
    rp = Path(path)
    solid = layer(rp, "solid", "opaque", 1, (0, 0, 200, 255))
    front = layer(rp, "front", "blend", 0, (200, 0, 0, 128))
    behind = layer(rp, "behind", "blend", 2, (200, 0, 0, 128))
    print(json.dumps([
        pixel(r.load_pass_model(rp, [front, solid], None)),
        pixel(r.load_pass_model(rp, [solid, front], None)),
        pixel(r.load_pass_model(rp, [behind, solid], None)),
    ]))
`),
  ).toEqual([
    [80, 0, 80, 255],
    [80, 0, 80, 255],
    [0, 0, 160, 255],
  ]);
});

it("sorts overlapping blend layers by depth and skips zero-alpha texels", async () => {
  expect(
    await preview(`
with TemporaryDirectory() as path:
    rp = Path(path)
    front = layer(rp, "front", "blend", 1, (200, 0, 0, 128))
    back = layer(rp, "back", "blend", 2, (0, 200, 0, 128))
    clear = layer(rp, "clear", "blend", 0, (255, 255, 255, 0))
    solid = layer(rp, "solid", "opaque", 3, (0, 0, 200, 255))
    full_alpha = layer(rp, "full_alpha", "blend", 2, (0, 0, 200, 255))
    model = r.load_pass_model(rp, [front, back, clear, solid], None)
    full = r.load_pass_model(rp, [full_alpha], None)
    opaque, glass = full.collect({"lamps": False, "dusk": False})
    print(json.dumps([pixel(model), len(opaque), [alpha for _, _, alpha in glass]]))
`),
  ).toEqual([[80, 40, 40, 255], 0, [1]]);
});

it("multiplies tinted RGB by the dye and preserves each pass's alpha", async () => {
  expect(
    await preview(`
with TemporaryDirectory() as path:
    rp = Path(path)
    rgb = (128, 64, 240)
    fixed = layer(rp, "fixed", "opaque", 0, (*rgb, 255))
    paint = layer(rp, "paint", "tinted", 1, (*rgb, 255), (*rgb, 72))
    print(json.dumps([
        [part.texture for part in r.load_pass_model(rp, [fixed, paint], dye).layers]
        for dye in (r.dye_palette.dye("blue"), None)
    ]))
`),
  ).toEqual([
    [
      [[[128, 64, 240, 255]]],
      [
        [
          [30, 17, 160, 255],
          [30, 17, 160, 72],
        ],
      ],
    ],
    [
      [[[128, 64, 240, 255]]],
      [
        [
          [128, 64, 240, 255],
          [128, 64, 240, 72],
        ],
      ],
    ],
  ]);
});

it("draws the lit atlas at full color when the lamps are on", async () => {
  expect(
    await preview(`
with TemporaryDirectory() as path:
    rp = Path(path)
    lamp = layer(rp, "lamp", "lit", 1, (200, 60, 14, 255), (0, 0, 0, 0))
    model = r.load_pass_model(rp, [lamp], r.dye_palette.dye("blue"))
    print(json.dumps([
        [[rgb, group] for _, rgb, group in model.collect({"lamps": lamps, "dusk": True})[0]]
        for lamps in (False, True)
    ]))
`),
  ).toEqual([[], [[[200, 60, 14], "lamp"]]]);
});

it("shows lit texels over coincident fixed faces only with lamps on", async () => {
  expect(
    await preview(`
with TemporaryDirectory() as path:
    rp = Path(path)
    fixed = layer(rp, "fixed", "opaque", 1, (0, 0, 200, 255))
    lamp = layer(rp, "lamp", "lit", 1, (200, 60, 14, 255))
    model = r.load_pass_model(rp, [fixed, lamp], None)
    print(json.dumps([pixel(model), pixel(model, lamps=True)]))
`),
  ).toEqual([
    [0, 0, 160, 255],
    [200, 60, 14, 255],
  ]);
});

it("lights the sports boat's alpha-zero lenses at full brightness", async () => {
  expect(
    await preview(`
lamp = r.PassLayer(*r.BOAT_LAYERS[-1], "lit")
model = r.load_pass_model(Path("packs/yasu_ride_rp"), [lamp], None)
faces, glass = model.collect({"lamps": True, "dusk": True})
print(json.dumps([bool(faces), all(rgb == (214, 217, 220) and group == "lamp"
                                  for _, rgb, group in faces), glass]))
`),
  ).toEqual([true, true, []]);
});

it.each([false, true])(
  "preserves every projected lamp sample over a uniform face with merge_texels=%s",
  async (merge) => {
    expect(
      await preview(`
with TemporaryDirectory() as path:
    rp = Path(path)
    fixed = layer(rp, "fixed", "opaque", 1, *([(0, 0, 200, 255)] * 18), height=3)
    pose = {"lamps": True, "dusk": False, "merge_texels": ${merge ? "True" : "False"}}
    def render(faces):
        return r.rasterize(faces, [], screen, 80, 60, bloom={},
                           background=[(0, 0, 0, 1)] * (80 * 60 * r.SUPERSAMPLE**2))
    results = []
    for alpha in (255, 0):
        pixels = [(240, 0, 0, alpha) if i in (1, 2, 7, 8, 14) else (0, 0, 0, 255-alpha)
                  for i in range(18)]
        lamp = layer(rp, "lamp", "lit", 1, *pixels, height=3)
        faces, _ = r.load_pass_model(rp, [fixed, lamp], None).collect(pose)
        lamps = [p for p in faces if p[2] == "lamp"]
        quads = [q for q, _, _ in faces]
        camera = r.Camera([v for q in quads for v in q], r.VIEW_DIRECTION)
        fit = r.fit(camera, quads)
        screen = r.ScreenFit(camera, fit.scale / 10, fit.off_x / 10, fit.off_y / 10)
        combined = render(faces)
        reference = render(lamps)
        results.append([any(reference[0::4]), combined[0::4] == reference[0::4],
                        any(combined[2::4]), all(rgb == (240, 0, 0) for _, rgb, _ in lamps)])
    print(json.dumps(results))
`),
    ).toEqual([
      [true, true, true, true],
      [true, true, true, true],
    ]);
  },
);

it("keeps masked lamps behind nearer faces in either layer order", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 100 }),
      fc.boolean(),
      async (depth, reverse) => {
        expect(
          await preview(`
with TemporaryDirectory() as path:
    rp = Path(path)
    lamp = layer(rp, "lamp", "lit", ${depth}, (200, 60, 14, 0))
    colors = []
    for z in (${depth} - 0.001, ${depth}, ${depth} + 0.001):
        fixed = layer(rp, "fixed", "opaque", z, (0, 0, 200, 255))
        layers = ${reverse ? "[lamp, fixed]" : "[fixed, lamp]"}
        colors.append(pixel(r.load_pass_model(rp, layers, None), lamps=True))
    print(json.dumps(colors))
`),
        ).toEqual([
          [0, 0, 160, 255],
          [200, 60, 14, 255],
          [200, 60, 14, 255],
        ]);
      },
    ),
  );
});

const plateStrips = (width: number, offset: number) =>
  preview(`
with TemporaryDirectory() as path:
    pixels = [(0, 0, 0, 0)] * ${width}
    pixels[${offset}] = (200, 60, 14, 255)
    rp = Path(path)
    plate = layer(rp, "plate", "opaque", 0, *pixels, plate=True)
    model = r.load_pass_model(rp, [plate], None)
    opaque, _ = model.collect({"lamps": False, "dusk": False})
    print(json.dumps([[quad[0][2], min(-x for x, _, _ in quad), max(-x for x, _, _ in quad)]
                      for quad, _, _ in opaque]))
`);

it("keeps the first opaque texel on the same edge of a four-texel plate", async () => {
  expect(await plateStrips(4, 0)).toEqual([
    [0, 0, 1],
    [1, 0, 1],
  ]);
});

it("aligns mirrored south cutouts with north across plate widths and offsets", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 64 }).chain((width) =>
        fc.record({
          width: fc.constant(width),
          offset: fc.integer({ min: 0, max: width - 1 }),
        }),
      ),
      async ({ width, offset }) => {
        const strips = await plateStrips(width, offset);
        expect(strips).toHaveLength(2);
        for (const [, left, right] of strips) {
          expect(left).toBeCloseTo(offset);
          expect(right).toBeCloseTo(offset + 1);
        }
      },
    ),
  );
});
