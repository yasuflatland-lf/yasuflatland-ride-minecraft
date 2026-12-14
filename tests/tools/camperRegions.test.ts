import { afterAll, describe, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());
const run = async <T>(setup: string, expression: string): Promise<T> =>
  JSON.parse(
    await python.run(`import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
m = load_tool('region_atlas')
materials = load_tool('camper_regions')
${setup}
print(json.dumps(${expression}))`),
  );

describe("camper region registry", () => {
  it("renders the registered base without running the generator", async () => {
    expect(
      await run(
        "kit = load_tool('camper_kit')",
        "m.audit(kit.LAYOUT, m.render_atlas(kit.LAYOUT))",
      ),
    ).toEqual([]);
  });
});

it("registers unique regions with valid materials and audits every shower face", async () => {
  const result = await run<string[]>(
    `
kit = load_tool('camper_kit')
shower = load_tool('camper_shower')
layout = kit.LAYOUT
built = shower.build()
regions = kit.REGISTRY.regions()
names = [region.name for region in regions]
assert len(names) == len(set(names))
assert "routed cream panel" in names
assert {r.material for r in regions if r.name.startswith("shower plate ")} == {
    materials.Material.TILE, materials.Material.METAL, materials.Material.STONE,
    materials.Material.LACQUER, materials.Material.CARPET,
}
for region in regions:
    assert region.width > 0 and region.height > 0, region.name
    assert isinstance(region.material, materials.Material), region.name
    if region.name == "base":
        continue
    alphas = {region.pixel(x, y)[3] for y in range(region.height) for x in range(region.width)}
    if region.name.startswith(("fridge plate ", "shower plate ")):
        assert 255 in alphas and alphas <= {0, 255}, (region.name, alphas)
        continue
    # The shared cab-seat slab includes transparent padding around its swatches.
    expected = {0, 255} if region.name == "green tweed and vinyl shared by both seats" else {255}
    assert alphas == expected, (region.name, alphas)
for cubes in built.values():
    for cube in cubes:
        for face in cube['uv'].values(): layout.bind_face(layout.face_region(face), face)
`,
    "m.audit(layout, m.render_atlas(layout))",
  );
  expect(result).toEqual([]);
});

it("keeps shower plates inside the source budget without compound rotations", async () => {
  await python.run(`
import sys
sys.path.insert(0, "tools")
from tool_loader import load_tool
shower = load_tool("camper_shower")
built = shower.build()
assert sum(map(len, built.values())) <= shower.ALLOCATION == 250
assert shower.ASSEMBLIES == built.assemblies == {}
assert set(built) == {"body", "body_cutout"}
for piece in shower._pieces():
    assert piece.assembly is None
    if piece.cube.tex:
        alpha = set(piece.cube.tex.rgba[3::4])
        assert alpha <= {0, 255}
        assert (0 in alpha) == (piece.bone == "body_cutout")
`);
});

it("maps shower plates into a caller's relocated atlas", async () => {
  expect(
    await run(
      `kit = load_tool('camper_kit')
shower = load_tool('camper_shower')
registry = m.RegionRegistry()
registry.register(kit.BASE_REF.region)
shower.register_regions(registry)
registry.register(m.Region('other area', 200, 800, materials.Material.WOOD, lambda x, y: (1, 2, 3, 255)))
layout = m.pack(registry)
assert layout.origin('base') != kit.LAYOUT.origin('base')
built = shower.camper_plates.emit(registry, shower.AREA, shower._pieces())
for cubes in built.values():
    for cube in cubes:
        for face in cube['uv'].values():
            layout.bind_face(layout.face_region(face), face)`,
      "m.audit(layout, m.render_atlas(layout))",
    ),
  ).toEqual([]);
});
