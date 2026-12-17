import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { VEHICLE_KINDS } from "../../src/domain/vehicle/kind";
import { fleetLimitOf } from "../../src/domain/vehicle/kinds/index";
import { TOOLBOX_BUILD_ITEMS } from "../../src/infrastructure/build/identifiers";
import { itemEntry } from "../../src/infrastructure/toolbox/itemEntry";
import { toolboxStock } from "../../src/infrastructure/toolbox/stock";
import {
  EQUIPMENT_SWITCH_TYPES,
  ITEM_TYPE,
  TOOLBOX_EQUIPMENT_ITEMS,
  TOOLBOX_VEHICLE_ITEMS,
} from "../../src/infrastructure/vehicle/bedrock/identifiers";
import {
  WARP_BLOCK_TYPE,
  WARP_TOOL_TYPE,
} from "../../src/infrastructure/warp/identifiers";

const BP = "packs/yasu_ride_bp";
const RP = "packs/yasu_ride_rp";
const toolboxId = "yasu_ride:toolbox";
const nameKey = `item.${toolboxId}.name`;

it("defines the toolbox as a single-stack item hidden from the Creative inventory", () => {
  const item = JSON.parse(
    readFileSync(`${BP}/items/yasu_ride/toolbox.item.json`, "utf8"),
  )["minecraft:item"];
  expect(item.description).toEqual({
    identifier: toolboxId,
    menu_category: { category: "none" },
  });
  expect(item.components).toEqual({
    "minecraft:icon": "yasu_ride_toolbox",
    "minecraft:max_stack_size": 1,
    "minecraft:use_modifiers": { use_duration: 0.1, movement_modifier: 1.0 },
    "minecraft:display_name": { value: nameKey },
  });
});

it("registers the toolbox icon in the item atlas", () => {
  const atlas = JSON.parse(
    readFileSync(`${RP}/textures/item_texture.json`, "utf8"),
  );
  expect(atlas.texture_data.yasu_ride_toolbox).toEqual({
    textures: "textures/items/yasu_ride/toolbox",
  });
});

it("keeps the toolbox out of recipes and creative catalog groups", () => {
  expect(existsSync(`${BP}/recipes/yasu_ride/toolbox.recipe.json`)).toBe(false);
  const catalog = JSON.parse(
    readFileSync(`${BP}/item_catalog/crafting_item_catalog.json`, "utf8"),
  )["minecraft:crafting_items_catalog"] as {
    categories: { groups: { items: string[] }[] }[];
  };
  for (const category of catalog.categories) {
    for (const group of category.groups) {
      expect(group.items).not.toContain(toolboxId);
    }
  }
});

it.each([
  ["en_US", "Ride Toolbox"],
  ["ja_JP", "Ride \u9053\u5177\u7bb1"],
])("defines the toolbox name in %s", (locale, name) => {
  const lang = readFileSync(`${RP}/texts/${locale}.lang`, "utf8");
  expect(
    lang.split(/\r?\n/).filter((line) => line.startsWith(`${nameKey}=`)),
  ).toEqual([`${nameKey}=${name}`]);
});

const stock = toolboxStock({
  vehicles: TOOLBOX_VEHICLE_ITEMS,
  building: TOOLBOX_BUILD_ITEMS,
  warpTool: WARP_TOOL_TYPE,
  warpBlock: WARP_BLOCK_TYPE,
  equipment: TOOLBOX_EQUIPMENT_ITEMS,
});
const items = Object.values(stock).flat();

it("covers every vehicle, equipment switch and Building Tools catalog entry", () => {
  const catalog = JSON.parse(
    readFileSync(`${BP}/item_catalog/crafting_item_catalog.json`, "utf8"),
  )["minecraft:crafting_items_catalog"] as {
    categories: {
      groups: { group_identifier: { name: string }; items: string[] }[];
    }[];
  };
  const building = catalog.categories
    .flatMap((category) => category.groups)
    .find(
      (group) => group.group_identifier.name === "yasu_build:building_tools",
    );
  expect(building).toBeDefined();
  const ids = items.map((item) => item.id);
  for (const id of [
    ...VEHICLE_KINDS.map((kind) => ITEM_TYPE[kind]),
    ...EQUIPMENT_SWITCH_TYPES,
    ...(building?.items ?? []),
  ]) {
    expect(ids, `Add the new item to the toolbox: ${id}`).toContain(id);
  }
  expect(items).toHaveLength(19);
  expect(
    items.filter((item) => item.supply === "each").map((item) => item.id),
  ).toEqual([...TOOLBOX_VEHICLE_ITEMS, WARP_BLOCK_TYPE]);
});

it("orders vehicles and equipment for the menu", () => {
  expect(stock.vehicles.map((item) => item.id)).toEqual([
    ITEM_TYPE.suv,
    ITEM_TYPE.bulldozer,
    ITEM_TYPE.scooter,
    ITEM_TYPE.camper,
    ITEM_TYPE.sportsboat,
  ]);
  expect(stock.equipment.map((item) => item.id)).toEqual(
    [
      "blade_switch",
      "wide_blade_switch",
      "road_paver_switch",
      "icebreaker_switch",
      "headlight_switch",
      "booster",
      "nav",
    ].map((name) => `yasu_ride:${name}`),
  );
});

it.each(["en_US", "ja_JP"])(
  "provides every item icon and translated label in %s",
  (locale) => {
    const lines = readFileSync(`${RP}/texts/${locale}.lang`, "utf8").split(
      /\r?\n/,
    );
    for (const key of [
      "vehicles",
      "building",
      "warp",
      "equipment",
      "take_all",
      "fleet_limits",
      "already_carried",
      "put_away",
      "put_away_count",
      "nothing_to_put_away",
    ]) {
      const prefix = `yasu_ride.toolbox.${key}=`;
      expect(
        lines.filter(
          (line) => line.startsWith(prefix) && line.length > prefix.length,
        ),
        prefix,
      ).toHaveLength(1);
    }
    for (const item of items) {
      const { textKey, iconPath } = itemEntry(item.id);
      expect(
        lines.some(
          (line) =>
            line.startsWith(`${textKey}=`) && line.length > textKey.length + 1,
        ),
        textKey,
      ).toBe(true);
      expect(existsSync(`${RP}/${iconPath}.png`), iconPath).toBe(true);
    }
  },
);

it("names exactly the vehicles limited to one per player", () => {
  expect(
    VEHICLE_KINDS.filter((kind) => fleetLimitOf(kind) === 1).sort(),
  ).toEqual(["bulldozer", "camper", "sportsboat"]);
});
