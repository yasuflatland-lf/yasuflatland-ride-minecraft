import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string, input = "") =>
  python.run(
    `import json, sys
sys.path.insert(0, "tools")
import plate_passes as passes
from plate_kit import Cube, Tex
${script}`,
    input,
  );

const byte = fc.integer({ min: 0, max: 255 });
const texel = fc.tuple(
  byte,
  byte,
  byte,
  fc.oneof(fc.constant(0), byte),
  fc.boolean(),
);

it("partitions visible texels by shade without holes or overlaps", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(texel, { minLength: 1, maxLength: 64 }),
      async (pixels) => {
        await run(
          `pixels = json.load(sys.stdin)
shades = frozenset(tuple(px[:3]) for px in pixels if px[4])
tile = Tex(len(pixels), 1, bytes(c for px in pixels for c in px[:4]))
paint, fixed = passes.split_by_shades(tile, shades)
for layer, is_paint in ((paint, True), (fixed, False)):
    expected = [bytes(px[:4]) if px[3] and (tuple(px[:3]) in shades) == is_paint else bytes(4)
                for px in pixels]
    assert (layer is None) == (not any(px[3] for px in expected))
    if layer:
        assert (layer.w, layer.h) == (tile.w, tile.h)
        for i, px in enumerate(expected):
            actual = layer.rgba[4*i:4*i+4]
            assert actual == px if px[3] else actual[3] == 0`,
          JSON.stringify(pixels),
        );
      },
    ),
  );
});

it("names a fixed plate containing a paint shade", async () => {
  await expect(
    run(`tile = Tex(2, 1, bytes([1,2,3,255,4,5,6,255]))
cube = Cube('body', (0,0,0), (2,1,1), (), None, tile)
piece = passes.Piece(cube, 'body', passes.Pass.FIXED, 'trim', 1)
passes.split_pieces([piece], frozenset({(1,2,3)}))`),
  ).rejects.toThrow(/body\/trim.*paint shade/);
});

it("rejects cutouts on lit faces before writing the emissive map", async () => {
  await expect(
    run(`from types import SimpleNamespace
face = {'uv': [2,0], 'uv_size': [-2,1]}
bone = {'cubes': [{'uv': {'south': face}}]}
geometry = {'minecraft:geometry': [{'bones': [bone]}]}
lit = passes.atlas_passes.AtlasPass(geometry, SimpleNamespace(size=(3,1)), bytes([255]*4 + [0]*8))
passes.write_lit(None, None, 'lens', lit)`),
  ).rejects.toThrow(/lens: 1 alpha-0/);
});

it("rejects two finishes for one fixed RGB", async () => {
  await expect(
    run(`rgb = (1,2,3)
passes.fixed_mer(b'', [(rgb, passes.mer.MER_OFF), (rgb, passes.mer.Mer(0,0,24))])`),
  ).rejects.toThrow(/Conflicting MER.*1, 2, 3/);
});

it("checks compound rotation counts before a plate is split", async () => {
  await expect(
    run(`from cube_tilt import cube_matrix
basis = tuple(zip(*cube_matrix((15,30,0))))
cube = Cube("hinge", (0,0,0), (1,1,1), basis, (1,2,3), None)
passes.check_assemblies([cube], {"hinge": 1})
passes.check_assemblies([cube], {"hinge": 2})`),
  ).rejects.toThrow(/assembly 'hinge' does not match/);
});

it("rejects an unknown SUV pass before it can enter the colour split", async () => {
  await expect(
    run(`from suv_plate_model import SuvKit
SuvKit().pass_("fiixed")`),
  ).rejects.toThrow(/TypeError: Unknown plate pass.*fiixed/);
});

it("enforces fixed tags emitted by the SUV kit", async () => {
  await expect(
    run(`import suv_plate_export
from suv_plate_model import SuvKit
from suv_plate_palette import PAINT_SHADES
kit = SuvKit()
kit.area("trim")
kit.region("trim.panel")
kit.box((0,0,0), (1,1,1), PAINT_SHADES[0])
assert kit.tags[0].pass_ is passes.Pass.FIXED
suv_plate_export.build(kit.cubes, kit.tags, "geometry.test")`),
  ).rejects.toThrow(/trim.panel.*paint shade/);
});
