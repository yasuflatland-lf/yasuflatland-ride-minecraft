import fc from "fast-check";
import { afterAll, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker({ hashSeed: 0 });
afterAll(() => python.close());
const setup = `import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
paint = load_tool('tinted_paint')
palette = load_tool('dye_palette')
coat = load_tool('texture_variants').UniformMer(load_tool('mer').Mer(0, 0, 16))
def build(pixels, shade, baked, tinted):
    layout = load_tool('region_atlas').Layout((), (len(pixels) // 4, 1), {})
    source = load_tool('atlas_passes').AtlasPass(None, layout, pixels)
    return paint.paint_atlases(source, paint.Finish('default', {shade: baked}),
                               paint.Finish('paint', {shade: tinted}), coat)
`;

const channel = fc.integer({ min: 0, max: 255 });
const rgb = fc.tuple(channel, channel, channel);

it("maps only prototype shades and keeps both alpha masks and the coat", async () => {
  await fc.assert(
    fc.asyncProperty(
      rgb,
      rgb,
      rgb,
      fc.array(fc.tuple(rgb, fc.constantFrom(0, 255)), {
        minLength: 1,
        maxLength: 50,
      }),
      async (shade, baked, tinted, others) => {
        await python.run(
          `${setup}
shade, baked, tinted, others = json.load(sys.stdin)
texels = [(shade, 0), (shade, 255), *others]
def pixels(colour):
    return b''.join(bytes((*(colour if rgb == shade else rgb), a)) for rgb, a in texels)
atlases = build(pixels(shade), tuple(shade), tuple(baked), tuple(tinted))
assert atlases.size == (len(texels), 1)
assert atlases.baked.color == pixels(baked)
assert atlases.tinted.color == pixels(tinted)
assert atlases.baked.mer == atlases.tinted.mer == coat
`,
          JSON.stringify([shade, baked, tinted, others]),
        );
      },
    ),
    { numRuns: 20 },
  );
});

it("rejects a partial-alpha texel anywhere in the pass", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.integer({ min: 1, max: 254 }),
      fc.integer({ min: 0, max: 10 }),
      async (alpha, offset) => {
        await python.run(
          `${setup}
alpha, offset = json.load(sys.stdin)
pixels = bytearray(11 * 4)
pixels[offset * 4 + 3] = alpha
try:
    build(bytes(pixels), (0,0,0), (1,2,3), (4,5,6))
except ValueError as error:
    assert str(error) == 'The paint pass has a partial-alpha texel'
else:
    raise AssertionError('accepted partial alpha')
`,
          JSON.stringify([alpha, offset]),
        );
      },
    ),
    { numRuns: 20 },
  );
});

it("multiplies colours commutatively with white as the identity", async () => {
  await fc.assert(
    fc.asyncProperty(rgb, rgb, async (a, b) => {
      await python.run(
        `${setup}
a, b = map(tuple, json.load(sys.stdin))
assert palette.multiply(a, b) == palette.multiply(b, a)
assert palette.multiply(a, (255, 255, 255)) == a
`,
        JSON.stringify([a, b]),
      );
    }),
    { numRuns: 20 },
  );
});

it("keeps the shaded stem first and retires all per-dye files", async () => {
  await python.run(`${setup}
from pathlib import Path
from unittest.mock import Mock
out = Mock()
directory = Path('textures')
shade = (255, 255, 255)
atlases = build(bytes((*shade, 255)), shade, (1, 2, 3), shade)
result = paint.write(out, directory, 'coat', atlases, retired=paint.retired_dye_stems('body'))
assert result.stored() == ('paint', 'default')
out.remove.assert_any_call(directory / 'coat_mer.png')
for dye in palette.DYES:
    for suffix in ('.png', '.texture_set.json'):
        out.remove.assert_any_call(directory / f'body_{dye.name}{suffix}')
`);
});
