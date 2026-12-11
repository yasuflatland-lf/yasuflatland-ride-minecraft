import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HEADLIGHT_SWITCH_TYPE } from "../../src/infrastructure/shared/identifiers";
import { HEADLIGHTS_PROPERTY } from "../../src/infrastructure/vehicle/bedrock/identifiers";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
describe.each(["suv", "sportsboat", "camper", "bulldozer", "scooter"])(
  "%s headlights (ADR 0020)",
  (vehicle) => {
    const entity = read(
      `packs/yasu_ride_bp/entities/yasu_ride/${vehicle}.se.json`,
    )["minecraft:entity"];
    const client = read(
      `packs/yasu_ride_rp/entity/yasu_ride/${vehicle}.ce.json`,
    )["minecraft:client_entity"].description;
    const controller = read(
      `packs/yasu_ride_rp/render_controllers/yasu_ride/${vehicle}.rc.json`,
    ).render_controllers[`controller.render.yasu_ride.${vehicle}`];
    const bones: { name: string; parent?: string; cubes?: unknown[] }[] = read(
      `packs/yasu_ride_rp/models/entity/yasu_ride/${vehicle}.geo.json`,
    )["minecraft:geometry"][0].bones;

    it("the vehicle starts with its headlights off, and the client sees the property", () => {
      expect(entity.description.properties[HEADLIGHTS_PROPERTY]).toEqual({
        type: "bool",
        default: false,
        client_sync: true,
      });
    });

    it("the lamps have cubes and follow their body or steering assembly", () => {
      const lamps = bones.find((b) => b.name === "headlights");
      expect(lamps?.parent).toBe(vehicle === "scooter" ? "steer" : "body");
      expect(lamps?.cubes?.length).toBeGreaterThan(0);
    });

    it("the base render controller keeps the unlit lamp material", () => {
      expect(controller.materials).toContainEqual({
        headlights: "Material.lamp",
      });
      expect(controller.arrays?.materials).toBeUndefined();
      expect(client.materials.lamp).toBe(
        vehicle === "suv" ? "entity_alphatest" : "entity",
      );
      expect(client.materials.lamp_lit).toBe("entity_emissive");
    });
  },
);

describe("SUV tail lights", () => {
  const bones: {
    name: string;
    parent?: string;
    cubes?: {
      origin: [number, number, number];
      size: [number, number, number];
      uv: Record<string, { uv: [number, number]; uv_size: [number, number] }>;
    }[];
  }[] = read("packs/yasu_ride_rp/models/entity/yasu_ride/suv.geo.json")[
    "minecraft:geometry"
  ][0].bones;
  const controller = read(
    "packs/yasu_ride_rp/render_controllers/yasu_ride/suv.rc.json",
  ).render_controllers["controller.render.yasu_ride.suv"];

  it("places both detailed tail faces and the third brake light on the tail bone", () => {
    const tail = bones.find((bone) => bone.name === "tail_lights");
    expect(tail?.parent).toBe("body");
    expect(tail?.cubes).toHaveLength(3);
    const sizes = (tail?.cubes ?? []).map((cube) => {
      expect(cube.uv.south).toBeDefined();
      return cube.size;
    });
    expect(sizes.filter(([w, h]) => w > 4 * h)).toHaveLength(1);
    expect(sizes.filter(([w, h]) => w < 4 * h)).toHaveLength(2);
  });

  it("uses the unlit material and hides the base pass when switched on", () => {
    expect(controller.materials).toContainEqual({
      tail_lights: "Material.lamp",
    });
    expect(controller.part_visibility).toContainEqual({
      tail_lights: "!query.property('yasu_ride:headlights')",
    });
  });

  it("places the lens, ring and auxiliary light plates on the headlights bone", () => {
    const lamps = bones.find(({ name }) => name === "headlights");
    // Two rings, two light strips and two side markers; the unlit lens interiors stay in the body.
    expect(lamps?.cubes).toHaveLength(6);
    for (const cube of lamps?.cubes ?? []) {
      expect(Object.keys(cube.uv)).toHaveLength(1);
      expect(cube.origin[2]).toBeLessThan(0);
    }
  });
});

describe("headlight switch (ADR 0020)", () => {
  it("has a named switch item and crafts it from a lever and glowstone dust", () => {
    const item = read(
      "packs/yasu_ride_bp/items/yasu_ride/headlight_switch.item.json",
    )["minecraft:item"];
    expect(item.description.identifier).toBe(HEADLIGHT_SWITCH_TYPE);
    const icon = item.components["minecraft:icon"];
    const texture = read("packs/yasu_ride_rp/textures/item_texture.json")
      .texture_data[icon]?.textures;
    expect(existsSync(`packs/yasu_ride_rp/${texture}.png`)).toBe(true);
    for (const lang of ["en_US", "ja_JP"]) {
      expect(
        readFileSync(`packs/yasu_ride_rp/texts/${lang}.lang`, "utf8"),
      ).toContain(`item.${HEADLIGHT_SWITCH_TYPE}.name=`);
    }
    const recipe = read(
      "packs/yasu_ride_bp/recipes/yasu_ride/headlight_switch.recipe.json",
    )["minecraft:recipe_shapeless"];
    expect(recipe.ingredients).toEqual([
      { item: "minecraft:lever" },
      { item: "minecraft:glowstone_dust" },
    ]);
  });
});

describe("SUV round headlights (ADR 0192)", () => {
  const rp = "packs/yasu_ride_rp";
  const bones: {
    name: string;
    parent?: string;
    pivot: [number, number, number];
    cubes?: {
      origin: [number, number, number];
      size: [number, number, number];
      uv: Record<
        "north" | "south",
        { uv: [number, number]; uv_size: [number, number] }
      >;
    }[];
  }[] = read(`${rp}/models/entity/yasu_ride/suv.geo.json`)[
    "minecraft:geometry"
  ][0].bones;
  const controllers = read(
    `${rp}/render_controllers/yasu_ride/suv.rc.json`,
  ).render_controllers;
  const base = controllers["controller.render.yasu_ride.suv"];
  const overlay = controllers["controller.render.yasu_ride.suv.lit"];
  const lens =
    bones
      .find(({ name }) => name === "headlights")
      ?.cubes?.filter(({ size: [w, h] }) => w === h && w > 4) ?? [];
  it("has no bezel bone, cutout material or cutout texels in front of the lens", () => {
    expect(bones.some(({ name }) => name === "headlight_bezels")).toBe(false);
    const client = read(`${rp}/entity/yasu_ride/suv.ce.json`)[
      "minecraft:client_entity"
    ].description;
    expect(client.materials.lamp_cutout).toBeUndefined();
    expect(JSON.stringify(base.materials)).not.toContain("headlight_bezels");
    expect(JSON.stringify(base.part_visibility)).not.toContain(
      "headlight_bezels",
    );
    expect(JSON.stringify(overlay.part_visibility)).not.toContain(
      "headlight_bezels",
    );
  });

  const interior =
    bones
      .find(({ name }) => name === "body")
      ?.cubes?.filter(
        ({ size: [w, h], origin: [, , z] }) =>
          w === h && w > 4 && Math.abs(z + 42.73) < 0.01,
      ) ?? [];

  it("uses square plates for both round lenses and their light rings", () => {
    expect(lens).toHaveLength(2);
    expect(interior).toHaveLength(2);
    for (const cube of [...lens, ...interior]) {
      expect(Math.abs(cube.uv.north.uv_size[0])).toBeGreaterThanOrEqual(5);
      expect(Math.abs(cube.uv.north.uv_size[1])).toBeGreaterThanOrEqual(5);
      expect(cube.size[0]).toBeCloseTo(cube.size[1]);
      expect(cube.size[2] / cube.size[0]).toBeCloseTo(0.05 / 4.28, 4);
    }
  });
});
