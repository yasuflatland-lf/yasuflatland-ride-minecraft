import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { readRgbaPng } from "../support/png";

const BP = "packs/yasu_ride_bp";
const RP = "packs/yasu_ride_rp";
const armorParents = new Map([
  ["waist", undefined],
  ["body", "waist"],
  ["head", "body"],
  ["rightArm", "body"],
  ["leftArm", "body"],
  ["rightLeg", "body"],
  ["leftLeg", "body"],
]);
const armor = {
  head: {
    protection: 3,
    durability: 407,
    enchantSlot: "armor_head",
    layer: "helmet_layer_visible",
    offset: "helmet",
  },
  chest: {
    protection: 8,
    durability: 592,
    enchantSlot: "armor_torso",
    layer: "chest_layer_visible",
    offset: "chestplate",
  },
  legs: {
    protection: 6,
    durability: 555,
    enchantSlot: "armor_legs",
    layer: "leg_layer_visible",
    offset: "leggings",
  },
  feet: {
    protection: 3,
    durability: 481,
    enchantSlot: "armor_feet",
    layer: "boot_layer_visible",
    offset: "boots",
  },
};
const pieces: {
  id: string;
  slot: keyof typeof armor;
  name_en: string;
  name_ja: string;
}[] = JSON.parse(readFileSync("tools/wardrobe.json", "utf8"));
const english = readFileSync(`${RP}/texts/en_US.lang`, "utf8").split(/\r?\n/);
const japanese = readFileSync(`${RP}/texts/ja_JP.lang`, "utf8").split(/\r?\n/);

it.each(pieces)("generates the $id wearable and its assets", (piece) => {
  const { id, slot, name_en, name_ja } = piece;
  const { protection, durability, enchantSlot, layer, offset } = armor[slot];
  const identifier = `yasu_ride:${id}`;
  const nameKey = `item.${identifier}.name`;
  const geometryId = `geometry.yasu_ride.${id}`;
  const item = JSON.parse(
    readFileSync(`${BP}/items/yasu_ride/${id}.item.json`, "utf8"),
  );
  expect(item).toEqual({
    format_version: "1.21.120",
    "minecraft:item": {
      description: { identifier, menu_category: { category: "items" } },
      components: {
        "minecraft:icon": `yasu_ride_${id}`,
        "minecraft:display_name": { value: nameKey },
        "minecraft:max_stack_size": 1,
        "minecraft:wearable": { slot: `slot.armor.${slot}`, protection },
        "minecraft:durability": {
          max_durability: durability,
          damage_chance: { min: 100, max: 100 },
        },
        "minecraft:enchantable": { slot: enchantSlot, value: 15 },
        "minecraft:repairable": {
          repair_items: [
            {
              items: ["minecraft:netherite_ingot"],
              repair_amount: "query.max_durability * 0.25",
            },
          ],
        },
        "minecraft:fire_resistant": { value: true },
      },
    },
  });
  const attachable = JSON.parse(
    readFileSync(`${RP}/attachables/yasu_ride/${id}.attachable.json`, "utf8"),
  );
  expect(attachable["minecraft:attachable"].description).toEqual({
    identifier: `${identifier}.player`,
    item: { [identifier]: "query.owner_identifier == 'minecraft:player'" },
    materials: { default: "armor", enchanted: "armor_enchanted" },
    textures: {
      default: "textures/entity/yasu_ride/wardrobe",
      enchanted: "textures/misc/enchanted_actor_glint",
    },
    geometry: { default: geometryId },
    scripts: {
      parent_setup: `variable.${layer} = 0.0;`,
      pre_animation: [
        "v.hide = c.owning_entity->q.is_invisible;",
        ...(slot === "head" ? ["v.hide = v.hide || c.is_first_person;"] : []),
      ],
      animate: ["offset"],
    },
    animations: { offset: `animation.armor.${offset}.offset` },
    render_controllers: ["controller.render.yasu_ride.wardrobe"],
  });
  const geometry = JSON.parse(
    readFileSync(`${RP}/models/entity/yasu_ride/${id}.geo.json`, "utf8"),
  );
  expect(geometry["minecraft:geometry"][0].description.identifier).toBe(
    geometryId,
  );
  for (const model of geometry["minecraft:geometry"]) {
    const bones: { name: string; parent?: string }[] = model.bones;
    const names = bones.map(({ name }) => name);
    expect(names).not.toContain("root");
    expect(
      bones
        .filter(({ parent }) => parent === undefined)
        .map(({ name }) => name),
    ).toEqual(["waist"]);
    for (const { name, parent } of bones) {
      expect(armorParents.has(name)).toBe(true);
      expect(parent).toBe(armorParents.get(name));
      if (parent !== undefined) expect(names).toContain(parent);
    }
  }
  const icon = readRgbaPng(`${RP}/textures/items/yasu_ride/${id}.png`);
  expect([icon.width, icon.height]).toEqual([16, 16]);
  for (const corner of [0, 15, 240, 255]) {
    expect(icon.pixels[corner * 4 + 3]).toBe(0);
  }
  expect(english).toContain(`${nameKey}=${name_en}`);
  expect(japanese).toContain(`${nameKey}=${name_ja}`);
});

it("keeps the openings below the long-hair wig's fringe and chin", () => {
  const document = JSON.parse(
    readFileSync(
      `${RP}/models/entity/yasu_ride/long_hair_wig.geo.json`,
      "utf8",
    ),
  );
  const model = document["minecraft:geometry"][0];
  const head = model.bones.find(
    (bone: { name: string }) => bone.name === "head",
  );
  const atlas = readRgbaPng(`${RP}/textures/entity/yasu_ride/wardrobe.png`);
  const alpha = (side: "north" | "down", u: number, v: number) => {
    const {
      uv: [x, y],
      uv_size: [width, height],
    } = head.cubes[0].uv[side];
    expect([width, height]).toEqual([8, 8]);
    return atlas.pixels[((y + v) * atlas.width + x + u) * 4 + 3];
  };
  expect(alpha("north", 4, 1)).toBe(255);
  expect(alpha("north", 4, 4)).toBe(0);
  expect(alpha("down", 4, 0)).toBe(255);
  expect(alpha("down", 4, 7)).toBe(0);
});

it.each([
  { id: "trousers", y: 0, height: 12 },
  { id: "shorts", y: 7, height: 5 },
])("generates the $id legs and dark waistband", ({ id, y, height }) => {
  type Cube = {
    origin: number[];
    size: number[];
    inflate: number;
    uv: Record<string, unknown>;
  };
  type Bone = { name: string; parent?: string; cubes?: Cube[] };
  const document = JSON.parse(
    readFileSync(`${RP}/models/entity/yasu_ride/${id}.geo.json`, "utf8"),
  );
  const bones: Bone[] = document["minecraft:geometry"][0].bones;
  expect(bones.map((bone) => bone.name)).toEqual([
    "waist",
    "body",
    "rightLeg",
    "leftLeg",
  ]);
  const onlyCube = (name: string, parent: string) => {
    const bone = bones.find((candidate) => candidate.name === name);
    expect(bone?.parent).toBe(parent);
    expect(bone?.cubes).toHaveLength(1);
    return bone?.cubes?.[0] as Cube;
  };
  const legs = ["rightLeg", "leftLeg"].map((name) => onlyCube(name, "body"));
  for (const [index, leg] of legs.entries()) {
    expect(leg.origin).toEqual([index === 0 ? -3.9 : -0.1, y, -2]);
    expect(leg.size).toEqual([4, height, 4]);
    expect(leg.inflate).toBe(0.3);
  }
  const waistband = onlyCube("body", "waist");
  expect(waistband.origin).toEqual([-4, 12, -2]);
  expect(waistband.size).toEqual([8, 1.5, 4]);
  expect(waistband.inflate).toBe(0.32);
  const dark = legs[0]?.uv.east;
  expect(waistband.uv).toEqual({
    north: dark,
    south: dark,
    east: dark,
    west: dark,
    up: dark,
    down: dark,
  });
});
