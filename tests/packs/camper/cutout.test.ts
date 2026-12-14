import { existsSync, readFileSync } from "node:fs";
import { afterAll, expect, it } from "vitest";
import { startPythonWorker } from "../../support/pythonWorker";
import { type Bone, bones, RP, readPng } from "./helpers";

const python = startPythonWorker();
afterAll(() => python.close());

it("binds the adapter's cut-out bones in the base pass and samples binary alpha", async () => {
  const names: string[] = JSON.parse(
    await python.run(`import json, sys
sys.path.insert(0, "tools")
from camper_plates import CUTOUT_BONES
print(json.dumps(CUTOUT_BONES))`),
  );
  const base = JSON.parse(
    readFileSync(`${RP}/render_controllers/yasu_ride/camper.rc.json`, "utf8"),
  ).render_controllers["controller.render.yasu_ride.camper"];
  const materials: Record<string, string>[] = base.materials;
  expect(
    materials.flatMap((entry) =>
      Object.keys(entry).filter((name) => entry[name] === "Material.cutout"),
    ),
  ).toEqual(names);
  expect(materials[1]).toEqual({ body_cutout: "Material.cutout" });
  const lit = `${RP}/models/entity/yasu_ride/camper_lit.geo.json`;
  const models: Bone[][] = [bones];
  if (existsSync(lit))
    models.push(
      JSON.parse(readFileSync(lit, "utf8"))["minecraft:geometry"][0].bones,
    );
  for (const model of models) {
    expect(model[model.findIndex((b) => b.name === "body") + 1]).toMatchObject({
      name: "body_cutout",
      parent: "body",
      pivot: [0, 0, 0],
    });
    for (const name of names)
      expect(
        model.some((b) => b.name === name),
        name,
      ).toBe(true);
  }
  const { pixels, width } = readPng("textures/entity/yasu_ride/camper");
  for (const bone of bones.filter((b) => names.includes(b.name))) {
    for (const cube of bone.cubes ?? []) {
      for (const {
        uv: [u, v],
        uv_size: [du, dv],
      } of Object.values(cube.uv)) {
        for (
          let y = Math.floor(Math.min(v, v + dv));
          y < Math.max(v, v + dv);
          y++
        ) {
          for (
            let x = Math.floor(Math.min(u, u + du));
            x < Math.max(u, u + du);
            x++
          ) {
            expect([0, 255]).toContain(pixels[(y * width + x) * 4 + 3]);
          }
        }
      }
    }
  }
});
