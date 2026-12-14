import fc from "fast-check";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const run = (script: string, input?: string) =>
  python.run(
    `import json, sys
sys.path.insert(0, "tools")
from enum import Enum
from plate_kit import Kit, Tex
from plate_regions import TileNames, face_rects, prepare
${script}`,
    input,
  );

it("keeps plate_regions independent of vehicle kinds", async () => {
  await run(`import ast
from pathlib import Path

kinds = Path("src/domain/vehicle/kinds")
prefixes = tuple(f"{kind.name}_" for kind in kinds.iterdir() if kind.is_dir())
path = Path("tools/plate_regions.py")
for node in ast.walk(ast.parse(path.read_text())):
    if isinstance(node, ast.Import):
        names = [alias.name for alias in node.names]
    elif isinstance(node, ast.ImportFrom):
        names = [node.module or "", *(alias.name for alias in node.names)]
    elif (isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
          and node.func.id == "load_tool"):
        names = [node.args[0].value]
    else:
        continue
    for name in names:
        assert not name.rsplit(".", 1)[-1].startswith(prefixes), (path, name)
`);
});

it("reuses equal material and tile pairs and assigns fresh names to distinct pairs", async () => {
  const panel = fc.tuple(fc.boolean(), fc.integer({ min: 0, max: 8 }));
  const sequence = fc.array(panel, { minLength: 2, maxLength: 22 });
  await fc.assert(
    fc.asyncProperty(
      fc.array(sequence, { minLength: 8, maxLength: 12 }),
      async (cases) => {
        await run(
          `class Material(Enum):
    FIXED = 0
    PAINT = 1

for panels in json.load(sys.stdin):
    for owner in ("area", None):
        names = TileNames()
        taken = {"test_panel_0"} if owner is None else set()
        expected = {}
        for paint, red in panels + panels[::-1]:
            material = Material(int(paint))
            tile = Tex(1, 1, bytes((red, 0, 0, 255)))
            name, register = names.name(owner, "test", material, tile, taken.__contains__)
            key = (paint, red)
            if key in expected:
                assert (name, register) == (expected[key], False)
            else:
                assert register
                assert name == f"test_panel_{len(taken)}"
                assert name not in taken
                taken.add(name)
                expected[key] = name
`,
          JSON.stringify(cases),
        );
      },
    ),
    { numRuns: 12 },
  );
});

it("covers the same texels when reversing plate U and leaves swatch faces unchanged", async () => {
  const dimension = fc.integer({ min: 1, max: 32 });
  const size = fc.tuple(dimension, dimension);
  await fc.assert(
    fc.asyncProperty(
      fc.array(size, { minLength: 8, maxLength: 12 }),
      async (sizes) => {
        await run(
          `swatch = Tex(4, 4, bytes((1, 2, 3, 255)) * 16)
assert face_rects(swatch, False, reverse_plate_u=True) == face_rects(swatch, False, reverse_plate_u=False)
for w, h in json.load(sys.stdin):
    tile = Tex(w, h, bytes((1, 2, 3, 255)) * w * h)
    forward = face_rects(tile, True, reverse_plate_u=False)
    reverse = face_rects(tile, True, reverse_plate_u=True)
    assert forward.keys() == reverse.keys() == {"north", "south"}
    for side, rect in forward.items():
        flipped = reverse[side]
        assert flipped.texels() == rect.texels()
        assert flipped.u == rect.u + rect.w
        assert flipped.w == -rect.w
`,
          JSON.stringify(sizes),
        );
      },
    ),
    { numRuns: 12 },
  );
});

it("requires an assembly for compound rotation", async () => {
  await expect(
    run(`kit = Kit()
kit.flat([(3, 5, 7), (7, 7, 11), (8, 7, 10), (4, 5, 6)], lambda p: (20, 40, 60), bleed=0)
prepare(kit.cubes, (1, 1, 1), label="compound", has_assembly=False)
`),
  ).rejects.toThrow(
    "ValueError: Compound rotation in compound requires an assembly (ADR 0167)",
  );
});

it("rejects alpha 128 and names the plate label", async () => {
  await expect(
    run(`kit = Kit()
kit.flat([(0, 0, 0), (2, 0, 0), (2, 2, 0), (0, 2, 0)], lambda p: (20, 40, 60, 128), bleed=0)
prepare(kit.cubes, (1, 1, 1), label="alpha_guard", has_assembly=False)
`),
  ).rejects.toThrow("ValueError: Non-binary alpha in alpha_guard");
});
