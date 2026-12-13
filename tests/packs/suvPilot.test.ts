import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startPythonWorker } from "../support/pythonWorker";

const RP = "packs/yasu_ride_test_rp";
const BP = "packs/yasu_ride_test_bp";
const PROBES = ["suv_pilot", "suv_pilot_matte"] as const;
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
  read(`${RP}/entity/yasu_ride_test/${name}.ce.json`)["minecraft:client_entity"]
    .description;
const serverOf = (name: string) =>
  read(`${BP}/entities/yasu_ride_test/${name}.se.json`)["minecraft:entity"];
const controllers: Record<string, Controller> = read(
  `${RP}/render_controllers/yasu_ride_test/suv_pilot.rc.json`,
).render_controllers;
const RENDER = "controller.render.yasu_ride_test.suv_pilot";

// The shipped SUV names its default (khaki) paint Texture.default.
const SUV_PAINTS: string[] = read(
  "packs/yasu_ride_rp/render_controllers/yasu_ride/suv.rc.json",
).render_controllers["controller.render.yasu_ride.suv"].arrays.textures[
  "Array.paints"
].map((texture: string) =>
  texture === "Texture.default" ? "khaki" : texture.replace(/^Texture\./, ""),
);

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

describe("SUV plate pilot probes", () => {
  it("orders paint textures and materials by variant", () => {
    const paint = controllers[`${RENDER}.paint`];
    expect(paint?.textures).toEqual(["Array.paints[query.variant]"]);
    expect(paint?.materials).toEqual([
      { "*": "Array.paint_materials[query.variant]" },
    ]);
    const textures = paint?.arrays?.textures?.["Array.paints"] ?? [];
    const materials = paint?.arrays?.materials?.["Array.paint_materials"] ?? [];
    expect(textures).toHaveLength(SUV_PAINTS.length);
    expect(materials).toHaveLength(SUV_PAINTS.length);
    for (const probe of PROBES) {
      const entity = serverOf(probe);
      const client = clientOf(probe);
      expect(client.materials.khaki).toBe("entity_alphatest");
      expect(client.materials.paint).toBe("entity_alphatest_change_color");
      SUV_PAINTS.forEach((name, variant) => {
        const group = entity.component_groups[`yasu_ride_test:paint_${name}`];
        expect(group?.["minecraft:variant"], `${probe} ${name}`).toEqual({
          value: variant,
        });
        const kind = name === "khaki" ? "khaki" : "paint";
        expect(textures[variant], `${probe} ${name}`).toBe(`Texture.${kind}`);
        expect(materials[variant], `${probe} ${name}`).toBe(`Material.${kind}`);
      });
    }
  });

  it("sets the dye index of every tinted paint", () => {
    for (const probe of PROBES) {
      const groups = serverOf(probe).component_groups;
      for (const name of SUV_PAINTS) {
        const expected = name === "khaki" ? 0 : DYE_INDEX[name];
        expect(expected, name).toBeTypeOf("number");
        expect(
          groups[`yasu_ride_test:paint_${name}`]["minecraft:color"],
          `${probe} ${name}`,
        ).toEqual({ value: expected });
      }
    }
  });

  it("switches each paint by an event of the same name and spawns khaki", () => {
    for (const probe of PROBES) {
      const entity = serverOf(probe);
      const groups = SUV_PAINTS.map((name) => `yasu_ride_test:paint_${name}`);
      for (const group of groups) {
        expect(entity.events[group], `${probe} ${group}`).toEqual({
          add: { component_groups: [group] },
          remove: {
            component_groups: groups.filter((other) => other !== group),
          },
        });
      }
      expect(entity.events["minecraft:entity_spawned"]).toEqual({
        add: { component_groups: ["yasu_ride_test:paint_khaki"] },
      });
    }
  });

  it("differs only in paint roughness between the two probes", () => {
    const [gloss, matte] = PROBES.map(clientOf);
    if (!gloss || !matte) throw new Error("missing probe client");
    expect(matte.geometry).toEqual(gloss.geometry);
    expect(gloss.geometry).toEqual({
      default: "geometry.yasu_ride_test.suv_pilot",
      paint: "geometry.yasu_ride_test.suv_pilot_paint",
      lit: "geometry.yasu_ride_test.suv_pilot_lit",
      glass: "geometry.yasu_ride_test.suv_pilot_glass",
    });
    expect(matte.materials).toEqual(gloss.materials);
    expect(matte.render_controllers).toEqual(gloss.render_controllers);
    for (const shared of ["fixed", "lit", "glass"]) {
      expect(matte.textures[shared], shared).toBe(gloss.textures[shared]);
    }
    for (const coat of ["paint", "khaki"]) {
      expect(matte.textures[coat], coat).not.toBe(gloss.textures[coat]);
    }
    for (const [client, roughness] of [
      [gloss, 16],
      [matte, 90],
    ] as const) {
      for (const coat of ["paint", "khaki"]) {
        const path = client.textures[coat];
        expect(path, `${client.identifier} ${coat}`).toBeDefined();
        expect(
          textureSet(path as string).metalness_emissive_roughness,
          `${client.identifier} ${coat}`,
        ).toEqual([0, 0, roughness]);
      }
    }
  });

  it("draws the fixed, paint, lit and blended glass passes", () => {
    const client = clientOf("suv_pilot");
    expect(client.materials).toMatchObject({
      default: "entity_alphatest",
      lamp_lit: "entity_emissive",
      glass: "entity_alphablend",
    });
    expect(client.render_controllers).toEqual([
      RENDER,
      `${RENDER}.paint`,
      `${RENDER}.glass`,
      { [`${RENDER}.lit`]: "query.property('yasu_ride_test:headlights')" },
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
    const hidden = {
      headlights: "!query.property('yasu_ride_test:headlights')",
    };
    expect(controllers[RENDER]?.part_visibility).toContainEqual(hidden);
    expect(controllers[`${RENDER}.paint`]?.part_visibility).toContainEqual(
      hidden,
    );
    expect(controllers[`${RENDER}.lit`]).toEqual({
      geometry: "Geometry.lit",
      materials: [{ "*": "Material.lamp_lit" }],
      textures: ["Texture.lit"],
      part_visibility: [
        { "*": false },
        { headlights: "query.property('yasu_ride_test:headlights')" },
      ],
    });
  });

  it("keeps the probes stationary, summon-only and switchable to lit lamps", () => {
    for (const probe of PROBES) {
      const entity = serverOf(probe);
      expect(entity.description).toEqual({
        identifier: `yasu_ride_test:${probe}`,
        is_spawnable: false,
        is_summonable: true,
        properties: {
          "yasu_ride_test:headlights": {
            type: "bool",
            default: false,
            client_sync: true,
          },
        },
      });
      expect(entity.components["minecraft:physics"]).toEqual({
        has_gravity: false,
        has_collision: false,
      });
      expect(entity.components["minecraft:damage_sensor"]).toEqual({
        triggers: [{ cause: "all", deals_damage: "no" }],
      });
      expect(entity.events["yasu_ride_test:lights_on"]).toEqual({
        set_property: { "yasu_ride_test:headlights": true },
      });
      expect(entity.events["yasu_ride_test:lights_off"]).toEqual({
        set_property: { "yasu_ride_test:headlights": false },
      });
    }
  });
});
