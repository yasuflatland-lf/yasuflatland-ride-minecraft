import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { CAMPING_GEAR_IDS } from "../../src/domain/vehicle/kinds";
import { BULLDOZER_EQUIPMENT } from "../../src/domain/vehicle/kinds/bulldozer/equipment";
import { SPORTSBOAT_EQUIPMENT } from "../../src/domain/vehicle/kinds/sportsboat/equipment";
import {
  BUILD_UNDO_TYPE,
  PASTE_PLACE_TYPE,
  PASTE_ROTATE_TYPE,
  SELECTION_WAND_TYPE,
} from "../../src/infrastructure/build/identifiers";
import {
  CAMP_TABLE_ITEM,
  CHAIR_KINDS,
  DUTCH_OVEN_ITEM,
  FIRE_PIT_ITEM,
  GAS_LANTERN_ITEM,
  ROOF_TENT_ITEM,
  TENT_ITEM,
} from "../../src/infrastructure/camp/identifiers";
import { id } from "../../src/infrastructure/shared/identifiers";
import {
  GIFT_CONTENTS,
  GIFT_ITEM,
} from "../../src/infrastructure/vehicle/bedrock/identifiers";
import {
  WARP_BLOCK_TYPE,
  WARP_TOOL_TYPE,
} from "../../src/infrastructure/warp/identifiers";
import {
  BULLDOZER_PACK_CONTRACT,
  SPORTSBOAT_PACK_CONTRACT,
} from "../support/packContract";
import { jsonFiles } from "../support/packFiles";
import { readRgbaPng } from "../support/png";
import { RESORT_CATALOG_ITEMS } from "../support/resortGear";

const BP = "packs/yasu_ride_bp";
const campingGear: { id: string }[] = JSON.parse(
  readFileSync("tools/camping_gear.json", "utf8"),
);
const decor = campingGear.map((item) => id(item.id));

const wardrobe: { id: string }[] = JSON.parse(
  readFileSync("tools/wardrobe.json", "utf8"),
);

function group(name: string, items: readonly string[], icon = items[0]) {
  return { group_identifier: { name, icon }, items };
}

const groups = [
  group(id("camping_gear_inside"), [GIFT_ITEM.camping_gear_box, ...decor]),
  group(id("camping_gear_outside"), [
    CHAIR_KINDS.low_chair.itemId,
    CHAIR_KINDS.noga_chair.itemId,
    TENT_ITEM,
    ROOF_TENT_ITEM,
    CAMP_TABLE_ITEM,
    FIRE_PIT_ITEM,
    DUTCH_OVEN_ITEM,
    GAS_LANTERN_ITEM,
  ]),
  group(id("resort_gear"), RESORT_CATALOG_ITEMS),
  group(
    SPORTSBOAT_PACK_CONTRACT.monitorGroup,
    SPORTSBOAT_EQUIPMENT.switches.map(({ item }) => id(item)),
  ),
  group(BULLDOZER_PACK_CONTRACT.monitorGroup, [
    SELECTION_WAND_TYPE,
    PASTE_ROTATE_TYPE,
    PASTE_PLACE_TYPE,
    BUILD_UNDO_TYPE,
    ...BULLDOZER_EQUIPMENT.switches.map(({ item }) => id(item)),
    WARP_TOOL_TYPE,
    WARP_BLOCK_TYPE,
  ]),
  group(
    id("wardrobe"),
    wardrobe.map((piece) => id(piece.id)),
    id("wardrobe_icon"),
  ),
];

it("lists all six creative groups and their items in order", () => {
  const catalog = JSON.parse(
    readFileSync(`${BP}/item_catalog/crafting_item_catalog.json`, "utf8"),
  );
  expect(catalog["minecraft:crafting_items_catalog"].categories).toEqual([
    { category_name: "items", groups },
  ]);
  expect(decor).toEqual(CAMPING_GEAR_IDS.map(id));
  expect(decor).toEqual(GIFT_CONTENTS.camping_gear_box);

  const items = groups.flatMap((group) => group.items);
  expect(groups).toHaveLength(6);
  expect(items.length).toBeGreaterThanOrEqual(47);
  expect(new Set(items).size).toBe(items.length);
  const available = new Set(
    [
      ...jsonFiles(`${BP}/items`).map((json) => json["minecraft:item"]),
      ...jsonFiles(`${BP}/blocks`).map((json) => json["minecraft:block"]),
    ].map(
      (entry) =>
        (entry as { description: { identifier: string } }).description
          .identifier,
    ),
  );
  expect(items.filter((item) => !available.has(item))).toEqual([]);
  expect(items).not.toContain(id("wardrobe_icon"));
});

it("uses a hidden, localized mirror and lipstick item as the wardrobe icon", () => {
  const identifier = id("wardrobe_icon");
  const nameKey = `item.${identifier}.name`;
  const rp = "packs/yasu_ride_rp";
  const item = JSON.parse(
    readFileSync(`${BP}/items/yasu_ride/wardrobe_icon.item.json`, "utf8"),
  );
  expect(item["minecraft:item"]).toEqual({
    description: { identifier },
    components: {
      "minecraft:icon": "yasu_ride_wardrobe_icon",
      "minecraft:display_name": { value: nameKey },
      "minecraft:max_stack_size": 1,
    },
  });
  for (const locale of ["en_US", "ja_JP"]) {
    const lines = readFileSync(`${rp}/texts/${locale}.lang`, "utf8").split(
      /\r?\n/,
    );
    const groupName = lines
      .find((line) => line.startsWith("yasu_ride:wardrobe="))
      ?.split("=")[1];
    expect(groupName).toBeTruthy();
    expect(lines).toContain(`${nameKey}=${groupName}`);
  }
  const { width, height, pixels } = readRgbaPng(
    `${rp}/textures/items/yasu_ride/wardrobe_icon.png`,
  );
  expect([width, height]).toEqual([16, 16]);
  for (const corner of [0, 15, 240, 255]) {
    expect(pixels[corner * 4 + 3]).toBe(0);
  }
  const pixel = (x: number, y: number) => {
    const offset = (y * width + x) * 4;
    return [...pixels.subarray(offset, offset + 4)];
  };
  expect(pixel(6, 4)).toEqual([186, 215, 229, 255]); // Mirror glass
  expect(pixel(10, 8)).toEqual([242, 48, 69, 255]); // Lipstick
});
