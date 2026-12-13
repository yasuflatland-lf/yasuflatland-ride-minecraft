import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PAINTS } from "../../src/domain/shared/paint";
import { readRgbaPng } from "../support/png";
import { startPythonWorker } from "../support/pythonWorker";

const RP = "packs/yasu_ride_rp";
const BP = "packs/yasu_ride_bp";
const kind = "suv";
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

type Bindings = Record<string, string>;
interface Client {
  identifier: string;
  materials: Bindings;
  textures: Bindings;
  geometry: Bindings;
  render_controllers: (string | Bindings)[];
}
interface Controller {
  geometry: string;
  textures: string[];
  materials: Bindings[];
  arrays?: {
    textures?: Record<string, string[]>;
    materials?: Record<string, string[]>;
  };
  part_visibility?: Record<string, boolean | string>[];
}

const clientOf = (name: string): Client =>
  read(`${RP}/entity/yasu_ride/${name}.ce.json`)["minecraft:client_entity"]
    .description;
const serverOf = (name: string) =>
  read(`${BP}/entities/yasu_ride/${name}.se.json`)["minecraft:entity"];
const controllers: Record<string, Controller> = read(
  `${RP}/render_controllers/yasu_ride/suv.rc.json`,
).render_controllers;
const RENDER = "controller.render.yasu_ride.suv";

const worker = startPythonWorker();
afterAll(() => worker.close());
let DYE_INDEX: Record<string, number> = {};
beforeAll(async () => {
  DYE_INDEX = JSON.parse(
    await worker.run(`import json, sys
sys.path.insert(0, 'tools')
from tool_loader import load_tool
print(json.dumps({d.name: d.index for d in load_tool('dye_palette').DYES}))`),
  );
});

const textureSet = (path: string) =>
  read(`${RP}/${path}.texture_set.json`)["minecraft:texture_set"];

describe("SUV plate textures", () => {
  it("orders paint textures and materials by variant", () => {
    const paint = controllers[`${RENDER}.paint`];
    expect(paint?.textures).toEqual(["Array.paints[query.variant]"]);
    expect(paint?.materials).toEqual([
      { "*": "Array.paint_materials[query.variant]" },
    ]);
    const textures = paint?.arrays?.textures?.["Array.paints"] ?? [];
    const materials = paint?.arrays?.materials?.["Array.paint_materials"] ?? [];
    expect(textures).toHaveLength(PAINTS.length);
    expect(materials).toHaveLength(PAINTS.length);
    const entity = serverOf(kind);
    const client = clientOf(kind);
    expect(client.materials.khaki).toBe("entity_alphatest");
    expect(client.materials.paint).toBe("entity_alphatest_change_color");
    PAINTS.forEach((name, variant) => {
      const group = entity.component_groups[`yasu_ride:paint_${name}`];
      expect(group?.["minecraft:variant"], `${kind} ${name}`).toEqual({
        value: variant,
      });
      const binding = name === "khaki" ? "khaki" : "paint";
      expect(textures[variant], name).toBe(`Texture.${binding}`);
      expect(materials[variant], name).toBe(`Material.${binding}`);
    });
  });

  it("sets the dye index of every tinted paint", () => {
    const groups = serverOf(kind).component_groups;
    for (const name of PAINTS) {
      const expected = name === "khaki" ? 0 : DYE_INDEX[name];
      expect(expected, name).toBeTypeOf("number");
      expect(
        groups[`yasu_ride:paint_${name}`]["minecraft:color"],
        `${kind} ${name}`,
      ).toEqual({ value: expected });
    }
  });

  it("uses glossy paint for both khaki and tinted variants", () => {
    const client = clientOf(kind);
    expect(client.geometry).toEqual({
      default: "geometry.yasu_ride.suv",
      paint: "geometry.yasu_ride.suv_paint",
      lit: "geometry.yasu_ride.suv_lit",
      glass: "geometry.yasu_ride.suv_glass",
    });
    for (const coat of ["paint", "khaki"]) {
      const path = client.textures[coat];
      if (!path) throw new Error(coat);
      expect(textureSet(path).metalness_emissive_roughness).toEqual([0, 0, 16]);
    }
  });

  it("draws the fixed, paint, lit and blended glass passes", () => {
    const client = clientOf("suv");
    expect(client.materials).toMatchObject({
      default: "entity_alphatest",
      lamp_lit: "entity_emissive",
      glass: "entity_alphablend",
    });
    expect(client.render_controllers).toEqual([
      RENDER,
      `${RENDER}.paint`,
      `${RENDER}.glass`,
      {
        [`${RENDER}.lit`]:
          "query.property('yasu_ride:headlights') || !query.property('yasu_ride:gear_down')",
      },
    ]);
    expect(controllers[RENDER]).toMatchObject({
      geometry: "Geometry.default",
      textures: ["Texture.fixed"],
      materials: [{ "*": "Material.default" }],
    });
    expect(controllers[`${RENDER}.glass`]).toEqual({
      geometry: "Geometry.glass",
      textures: ["Texture.glass"],
      materials: [{ "*": "Material.glass" }],
    });
    for (const bone of ["headlights", "tail_lights"]) {
      const hidden = { [bone]: "!query.property('yasu_ride:headlights')" };
      for (const pass of [RENDER, `${RENDER}.paint`]) {
        expect(controllers[pass]?.part_visibility).toContainEqual(hidden);
      }
    }
    expect(controllers[`${RENDER}.lit`]).toEqual({
      geometry: "Geometry.lit",
      materials: [{ "*": "Material.lamp_lit" }],
      textures: ["Texture.lit"],
      part_visibility: [
        { "*": false },
        { headlights: "query.property('yasu_ride:headlights')" },
        { "glow_*": "!query.property('yasu_ride:gear_down')" },
        { tail_lights: "query.property('yasu_ride:headlights')" },
      ],
    });
  });
});

it("preserves plate cutouts and khaki shading while only glazing has partial alpha", () => {
  const load = (name: string) =>
    readRgbaPng(`${RP}/textures/entity/yasu_ride/suv${name}.png`);
  for (const name of ["", "_paint", "_khaki", "_lit", "_glass"]) {
    const alpha = new Set(load(name).pixels.filter((_, i) => i % 4 === 3));
    expect(
      [...alpha].some((a) => a > 0 && a < 255),
      name,
    ).toBe(name === "_glass");
  }
  const paint = load("_paint");
  const khaki = load("_khaki");
  expect([khaki.width, khaki.height]).toEqual([paint.width, paint.height]);
  const expected = Buffer.from(paint.pixels);
  for (let i = 0; i < expected.length; i += 4) {
    if (!expected[i + 3]) continue;
    for (const [channel, tint] of [142, 128, 88].entries())
      expected[i + channel] = Math.round(
        (expected.readUInt8(i + channel) * tint) / 255,
      );
  }
  expect(khaki.pixels.equals(expected)).toBe(true);
  expect(
    textureSet("textures/entity/yasu_ride/suv").metalness_emissive_roughness,
  ).toBe("suv_mer");
  expect(
    textureSet("textures/entity/yasu_ride/suv_glass")
      .metalness_emissive_roughness,
  ).toEqual([0, 0, 32]);
});
