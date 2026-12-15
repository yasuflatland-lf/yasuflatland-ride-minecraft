import { afterAll, expect, it } from "vitest";
import { PAINTS } from "../../src/domain/shared/paint";
import { startPythonWorker } from "../support/pythonWorker";

const python = startPythonWorker();
afterAll(() => python.close());

const setup = `
import json, sys
from pathlib import Path
sys.path.insert(0, "tools")
import render_preview as preview
`;

const fixture = `
from tempfile import TemporaryDirectory

arrays, materials, textures, paints = json.load(sys.stdin)
controller = {"arrays": arrays, "textures": ["Array.paints[query.variant]"]}
controller["materials"] = [{
    "*": "Array.paint_materials[query.variant]" if "materials" in arrays else "Material.default",
}]
description = {"materials": materials, "textures": textures}
with TemporaryDirectory() as directory:
    rp = Path(directory)
    for path, data in (
        (preview.BOAT_CONTROLLER, {"render_controllers": {"controller.render.yasu_ride.sportsboat.paint": controller}}),
        (preview.BOAT_ENTITY, {"minecraft:client_entity": {"description": description}}),
    ):
        file = rp / path
        file.parent.mkdir(parents=True)
        file.write_text(json.dumps(data))
    bindings = [preview.boat_paint_binding(rp, paint) for paint in paints]
print(json.dumps({"bindings": bindings, "red": preview.dye_palette.dye("red")}))
`;

it("uses the same paint variant order as the game", async () => {
  const variants = await python.run(`${setup}
print(json.dumps(preview.PAINT_VARIANTS))
`);
  expect(JSON.parse(variants)).toEqual(PAINTS);
});

it("resolves each baked color atlas through its texture slot", async () => {
  const paths = PAINTS.map((paint) => `textures/entity/${paint}`);
  const keys = PAINTS.map((_, variant) => `hull_${variant}`);
  const { bindings } = JSON.parse(
    await python.run(
      setup + fixture,
      JSON.stringify([
        { textures: { "Array.paints": keys.map((key) => `Texture.${key}`) } },
        { default: "entity_alphatest" },
        Object.fromEntries(keys.map((key, index) => [key, paths[index]])),
        PAINTS,
      ]),
    ),
  );
  expect(bindings).toEqual(paths.map((path) => [`${path}.png`, null]));
});

it("applies a dye only when the selected material multiplies the shared atlas", async () => {
  const isBaked = (paint: string) => paint === "khaki" || paint === "black";
  const { bindings, red } = JSON.parse(
    await python.run(
      setup + fixture,
      JSON.stringify([
        {
          textures: {
            "Array.paints": PAINTS.map((paint) =>
              isBaked(paint) ? "Texture.baked" : "Texture.shared",
            ),
          },
          materials: {
            "Array.paint_materials": PAINTS.map((paint) =>
              isBaked(paint) ? "Material.plain" : "Material.paint",
            ),
          },
        },
        {
          plain: "entity_alphatest",
          paint: "entity_alphatest_change_color",
        },
        { baked: "textures/entity/baked", shared: "textures/entity/shared" },
        ["khaki", "black", "red"],
      ]),
    ),
  );
  expect(bindings).toEqual([
    ["textures/entity/baked.png", null],
    ["textures/entity/baked.png", null],
    ["textures/entity/shared.png", red],
  ]);
});

it("binds the shipped black default atlas without a dye", async () => {
  const binding = await python.run(`${setup}
print(json.dumps(preview.boat_paint_binding(Path("packs/yasu_ride_rp"), "khaki")))
`);
  expect(JSON.parse(binding)).toEqual([
    "textures/entity/yasu_ride/sportsboat.png",
    null,
  ]);
});
