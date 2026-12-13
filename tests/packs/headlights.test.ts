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
      if (vehicle === "suv") {
        expect(controller.materials).toEqual([{ "*": "Material.default" }]);
        expect(client.materials.default).toBe("entity_alphatest");
        return;
      }
      expect(controller.materials).toContainEqual({
        headlights: "Material.lamp",
      });
      expect(controller.arrays?.materials).toBeUndefined();
      expect(client.materials.lamp).toBe("entity");
      expect(client.materials.lamp_lit).toBe("entity_emissive");
    });
  },
);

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

it("switches both SUV lamp assemblies without moving the lens plates", () => {
  const bones = (suffix: string) =>
    read(`packs/yasu_ride_rp/models/entity/yasu_ride/suv${suffix}.geo.json`)[
      "minecraft:geometry"
    ][0].bones;
  for (const name of ["headlights", "tail_lights"]) {
    const plates = (suffix: string) =>
      bones(suffix)
        .find((bone: { name: string }) => bone.name === name)
        .cubes.map(({ uv, ...shape }: { uv: unknown }) => shape);
    const off = plates("");
    expect(off).toHaveLength(name === "headlights" ? 14 : 10);
    expect(plates("_lit")).toEqual(off);
  }
});
