import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

const BP = "packs/yasu_ride_bp";
const RP = "packs/yasu_ride_rp";
const toolboxId = "yasu_ride:toolbox";
const nameKey = `item.${toolboxId}.name`;

it("defines the toolbox as a hidden single-stack item", () => {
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
