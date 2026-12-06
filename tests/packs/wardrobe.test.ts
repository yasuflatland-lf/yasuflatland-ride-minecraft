import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { type Bone, worldCorners } from "../support/geometry";
import { readRgbaPng } from "../support/png";
import { expectFabricColor } from "../support/wardrobe";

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

function readModels(
  id: string,
): { description: { identifier: string }; bones: Bone[] }[] {
  const document = JSON.parse(
    readFileSync(`${RP}/models/entity/yasu_ride/${id}.geo.json`, "utf8"),
  );
  return document["minecraft:geometry"];
}

function cubeBounds(bones: Bone[]) {
  return bones.flatMap((bone) =>
    (bone.cubes ?? []).map((cube) => {
      const corners = worldCorners(bones, bone, cube);
      return ([0, 1, 2] as const).map((axis) => {
        const coordinates = corners.map((point) => point[axis]);
        return { min: Math.min(...coordinates), max: Math.max(...coordinates) };
      });
    }),
  );
}

it("layers each wardrobe piece above the skin or clothing it covers", () => {
  const skinInflate = { head: 0.5, chest: 0.25, legs: 0.25 };
  const models = pieces.map(({ id, slot }) => {
    const geometries = readModels(id);
    return {
      id,
      slot,
      inflate: Math.max(
        ...geometries.flatMap(({ bones }) =>
          bones.flatMap(({ cubes }) =>
            (cubes ?? []).map((cube) => cube.inflate ?? 0),
          ),
        ),
      ),
      bounds: geometries.flatMap(({ bones }) => cubeBounds(bones)),
    };
  });
  for (const { id, slot, inflate, bounds } of models) {
    if (slot !== "feet") {
      expect(inflate, id).toBeGreaterThan(skinInflate[slot]);
      continue;
    }
    for (const other of models) {
      const overlap =
        other.slot === "chest" &&
        bounds.some((foot) =>
          other.bounds.some((chest) =>
            foot.every(({ min, max }, axis) => {
              const chestAxis = chest[axis];
              return chestAxis && min < chestAxis.max && max > chestAxis.min;
            }),
          ),
        );
      if (other.slot === "legs" || overlap) {
        expect(inflate, `${id} over ${other.id}`).toBeGreaterThan(
          other.inflate,
        );
      }
    }
  }
});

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
        "minecraft:icon": {
          textures: {
            default: `yasu_ride_${id}`,
            dyed: `yasu_ride_${id}_dyed`,
          },
        },
        "minecraft:dyeable": {},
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
  expect(attachable.format_version).toBe("1.21.30");
  const slotIndex = { head: 0, chest: 1, legs: 2, feet: 3 }[slot];
  expect(attachable["minecraft:attachable"].description).toEqual({
    identifier: `${identifier}.player`,
    item: { [identifier]: "query.owner_identifier == 'minecraft:player'" },
    materials: {
      default: "armor",
      dyed: "entity_alphatest_change_color",
      enchanted: "armor_enchanted",
      dyed_enchanted: "entity_alphatest_change_color_glint",
    },
    textures: {
      default: "textures/entity/yasu_ride/wardrobe",
      dyed: "textures/entity/yasu_ride/wardrobe_dyed",
      enchanted: "textures/misc/enchanted_actor_glint",
    },
    geometry: { default: geometryId },
    scripts: {
      parent_setup: `variable.${layer} = 0.0;`,
      pre_animation: [
        "v.hide = c.owning_entity->q.is_invisible;",
        ...(slot === "head" ? ["v.hide = v.hide || c.is_first_person;"] : []),
        `v.is_dyed = q.armor_color_slot(${slotIndex},0) != 1.0 || q.armor_color_slot(${slotIndex},1) != 1.0 || q.armor_color_slot(${slotIndex},2) != 1.0;`,
      ],
      animate: ["offset"],
    },
    animations: { offset: `animation.armor.${offset}.offset` },
    render_controllers: ["controller.render.yasu_ride.wardrobe"],
  });
  const models = readModels(id);
  expect(models[0]?.description.identifier).toBe(geometryId);
  for (const { bones } of models) {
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
  {
    id: "long_hair_wig",
    bone: "head",
    samples: [
      { side: "up", x: 0, y: 0, w: 4, h: 4, rgb: [0x6f, 0x49, 0x30] },
      { side: "north", x: 0, y: 0, w: 8, h: 2, rgb: [0x4a, 0x2e, 0x1e] },
      { side: "down", x: 0, y: 0, w: 8, h: 3, rgb: [0x33, 0x1e, 0x13] },
    ],
    iconOutline: [0x33, 0x1e, 0x13],
    iconPosition: [5, 1],
  },
  {
    id: "t_shirt",
    bone: "body",
    samples: [
      { side: "up", x: 0, y: 0, w: 4, h: 4, rgb: [0x64, 0xaa, 0xe7] },
      { side: "north", x: 0, y: 2, w: 8, h: 10, rgb: [0x3c, 0x8d, 0xd6] },
      { side: "north", x: 3, y: 0, w: 2, h: 2, rgb: [0x22, 0x67, 0xa5] },
    ],
    iconOutline: [0x22, 0x67, 0xa5],
    iconPosition: [4, 2],
  },
] as const)(
  "preserves the device-checked colors for $id",
  ({ id, bone, samples, iconOutline, iconPosition }) => {
    const uv = readModels(id)[0]?.bones.find(({ name }) => name === bone)
      ?.cubes?.[0]?.uv;
    if (!uv || Array.isArray(uv))
      throw new Error(`Missing per-face UVs for ${id}`);
    const atlas = readRgbaPng(`${RP}/textures/entity/yasu_ride/wardrobe.png`);
    for (const { side, x, y, w, h, rgb } of samples) {
      const origin = uv[side]?.uv;
      if (!origin) throw new Error(`Missing ${side} UVs for ${id}`);
      const offsets = Array.from({ length: w * h }, (_, i) => {
        const u = origin[0] + x + (i % w);
        const v = origin[1] + y + Math.floor(i / w);
        return (v * atlas.width + u) * 4;
      });
      rgb.forEach((channel, i) => {
        const sum = offsets.reduce(
          (n, offset) => n + atlas.pixels.readUInt8(offset + i),
          0,
        );
        expect(
          Math.abs(sum / offsets.length - channel),
          side,
        ).toBeLessThanOrEqual(Math.max(1, channel * 0.035));
      });
      expect(
        offsets.every((offset) => atlas.pixels[offset + 3] === 255),
        side,
      ).toBe(true);
    }
    const icon = readRgbaPng(`${RP}/textures/items/yasu_ride/${id}.png`);
    const index = (iconPosition[1] * icon.width + iconPosition[0]) * 4;
    expect([...icon.pixels.subarray(index, index + 4)]).toEqual([
      ...iconOutline,
      255,
    ]);
  },
);

it.each([
  { id: "trousers", dark: [33, 52, 85] },
  { id: "shorts", dark: [130, 113, 85] },
])("uses dark fabric on the $id leg sides and waistband", ({ id, dark }) => {
  const atlas = readRgbaPng(`${RP}/textures/entity/yasu_ride/wardrobe.png`);
  const bones = readModels(id)[0]?.bones ?? [];
  for (const bone of bones.filter(
    ({ name }) => name === "body" || name.endsWith("Leg"),
  )) {
    for (const cube of bone.cubes ?? []) {
      if (!cube.uv || Array.isArray(cube.uv))
        throw new Error(`Missing ${id} UVs`);
      const sides =
        bone.name === "body"
          ? ["north", "south", "east", "west", "up", "down"]
          : ["east", "west"];
      for (const side of sides) {
        const face = cube.uv[side];
        if (!face) throw new Error(`Missing ${bone.name} ${side}`);
        const [x, y] = face.uv;
        const [w, h] = face.uv_size;
        for (let row = y; row < y + h; row++) {
          for (let col = x; col < x + w; col++) {
            const offset = 4 * (row * atlas.width + col);
            expectFabricColor(
              atlas.pixels.subarray(offset, offset + 4),
              dark,
              `${bone.name} ${side}`,
            );
          }
        }
      }
    }
  }
});

it.each([
  { id: "trousers", y: 0, height: 12 },
  { id: "shorts", y: 7, height: 5 },
])("generates the $id legs and waistband geometry", ({ id, y, height }) => {
  type Cube = {
    origin: number[];
    size: number[];
    inflate: number;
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
});
