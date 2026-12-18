import { readFileSync } from "node:fs";
import { expect } from "vitest";

export type ItemRow = {
  id: string;
  icon: string;
  texture: string;
  iconSize: 16 | 32;
  stack: 1 | 16 | 64;
  category: "items" | "none";
  use: boolean;
  recipe: "shaped" | "shapeless" | "none";
  // Full-bleed control previews have opaque corners and cannot meet this contract.
  preview?: { path: string; size: 64 | 128 };
  names: { en_US: string; ja_JP: string };
};

export const GENERATED_ITEM_SOURCE = "tools/camping_gear.json";

export const ITEMS: readonly ItemRow[] = [
  {
    id: "yasu_build:build_undo",
    icon: "yasu_build_build_undo",
    texture: "textures/items/yasu_build/build_undo",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    names: {
      en_US: "Build Undo",
      ja_JP: "\u30d3\u30eb\u30c9\u53d6\u308a\u6d88\u3057",
    },
  },
  {
    id: "yasu_build:paste_place",
    icon: "yasu_build_paste_place",
    texture: "textures/items/yasu_build/paste_place",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    names: {
      en_US: "Paste Place",
      ja_JP: "\u8cbc\u308a\u4ed8\u3051\u914d\u7f6e",
    },
  },
  {
    id: "yasu_build:paste_rotate",
    icon: "yasu_build_paste_rotate",
    texture: "textures/items/yasu_build/paste_rotate",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    names: {
      en_US: "Paste Rotate",
      ja_JP: "\u8cbc\u308a\u4ed8\u3051\u56de\u8ee2",
    },
  },
  {
    id: "yasu_build:selection_wand",
    icon: "yasu_build_selection_wand",
    texture: "textures/items/yasu_build/selection_wand",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    preview: {
      path: "docs/images/items/building-tools/selection_wand.png",
      size: 64,
    },
    names: {
      en_US: "Selection Wand",
      ja_JP: "\u7bc4\u56f2\u9078\u629e\u30ef\u30f3\u30c9",
    },
  },
  {
    id: "yasu_build:spawn_glass",
    icon: "yasu_build_spawn_glass",
    texture: "textures/items/yasu_build/spawn_glass",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    names: {
      en_US: "Spawn Glass",
      ja_JP: "\u30ac\u30e9\u30b9\u8a2d\u7f6e",
    },
  },
  {
    id: "yasu_build:warp_tool",
    icon: "yasu_build_warp_tool",
    texture: "textures/items/yasu_build/warp_tool",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    preview: {
      path: "docs/images/items/building-tools/warp_tool.png",
      size: 64,
    },
    names: {
      en_US: "Warp Tool",
      ja_JP: "\u30ef\u30fc\u30d7\u30c4\u30fc\u30eb",
    },
  },
  {
    id: "yasu_ride:beach_chair_item",
    icon: "yasu_ride_beach_chair",
    texture: "textures/items/yasu_ride/beach_chair_item",
    iconSize: 32,
    stack: 1,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/beach_chair.png",
      size: 128,
    },
    names: {
      en_US: "Beach Chair",
      ja_JP: "\u30d3\u30fc\u30c1\u30c1\u30a7\u30a2",
    },
  },
  {
    id: "yasu_ride:beach_parasol_item",
    icon: "yasu_ride_beach_parasol",
    texture: "textures/items/yasu_ride/beach_parasol_item",
    iconSize: 32,
    stack: 1,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/beach_parasol.png",
      size: 128,
    },
    names: {
      en_US: "Beach Parasol",
      ja_JP: "\u30d3\u30fc\u30c1\u30d1\u30e9\u30bd\u30eb",
    },
  },
  {
    id: "yasu_ride:blade_switch",
    icon: "yasu_ride_blade_switch",
    texture: "textures/items/yasu_ride/blade_switch",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    preview: {
      path: "docs/images/items/building-tools/blade_switch.png",
      size: 64,
    },
    names: {
      en_US: "Blade Up/Down",
      ja_JP: "\u30d6\u30ec\u30fc\u30c9\u4e0a\u4e0b",
    },
  },
  {
    id: "yasu_ride:booster",
    icon: "yasu_ride_booster",
    texture: "textures/items/yasu_ride/booster",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "none",
    preview: {
      path: "docs/images/items/vehicle-switches/booster.png",
      size: 64,
    },
    names: {
      en_US: "Booster",
      ja_JP: "\u30d6\u30fc\u30b9\u30bf\u30fc",
    },
  },
  {
    id: "yasu_ride:bulldozer_item",
    icon: "yasu_ride_bulldozer_item",
    texture: "textures/items/yasu_ride/bulldozer_item",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    names: {
      en_US: "Bulldozer",
      ja_JP: "\u30d6\u30eb\u30c9\u30fc\u30b6\u30fc",
    },
  },
  {
    id: "yasu_ride:camp_table_item",
    icon: "yasu_ride_camp_table_item",
    texture: "textures/items/yasu_ride/camp_table_item",
    iconSize: 32,
    stack: 16,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/camp_table.png",
      size: 128,
    },
    names: {
      en_US: "Camp Table",
      ja_JP: "\u30ad\u30e3\u30f3\u30d7\u30c6\u30fc\u30d6\u30eb",
    },
  },
  {
    id: "yasu_ride:camper_item",
    icon: "yasu_ride_camper_item",
    texture: "textures/items/yasu_ride/camper_item",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    names: {
      en_US: "Camper",
      ja_JP: "\u30ad\u30e3\u30f3\u30d4\u30f3\u30b0\u30ab\u30fc",
    },
  },
  {
    id: "yasu_ride:camping_gear_box",
    icon: "yasu_ride_camping_gear_box",
    texture: "textures/items/yasu_ride/camping_gear_box",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "none",
    names: {
      en_US: "Camping Gear Box",
      ja_JP: "\u30ad\u30e3\u30f3\u30d4\u30f3\u30b0\u7528\u54c1\u306e\u7bb1",
    },
  },
  {
    id: "yasu_ride:dining_chair_item",
    icon: "yasu_ride_dining_chair",
    texture: "textures/items/yasu_ride/dining_chair_item",
    iconSize: 32,
    stack: 1,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/dining_chair.png",
      size: 128,
    },
    names: {
      en_US: "Dining Chair",
      ja_JP: "\u30c0\u30a4\u30cb\u30f3\u30b0\u30c1\u30a7\u30a2\u30fc",
    },
  },
  {
    id: "yasu_ride:dining_table_item",
    icon: "yasu_ride_dining_table",
    texture: "textures/items/yasu_ride/dining_table_item",
    iconSize: 32,
    stack: 1,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/dining_table.png",
      size: 128,
    },
    names: {
      en_US: "Dining Table",
      ja_JP: "\u30c0\u30a4\u30cb\u30f3\u30b0\u30c6\u30fc\u30d6\u30eb",
    },
  },
  {
    id: "yasu_ride:dutch_oven_item",
    icon: "yasu_ride_dutch_oven_item",
    texture: "textures/items/yasu_ride/dutch_oven_item",
    iconSize: 32,
    stack: 16,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/dutch_oven.png",
      size: 128,
    },
    names: {
      en_US: "Dutch Oven",
      ja_JP: "Dutch Oven",
    },
  },
  {
    id: "yasu_ride:fire_pit_item",
    icon: "yasu_ride_fire_pit_item",
    texture: "textures/items/yasu_ride/fire_pit_item",
    iconSize: 32,
    stack: 16,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/fire_pit.png",
      size: 128,
    },
    names: {
      en_US: "Fire Pit",
      ja_JP: "\u711a\u304d\u706b\u53f0",
    },
  },
  {
    id: "yasu_ride:gas_lantern_item",
    icon: "yasu_ride_gas_lantern_item",
    texture: "textures/items/yasu_ride/gas_lantern_item",
    iconSize: 32,
    stack: 16,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/gas_lantern.png",
      size: 128,
    },
    names: {
      en_US: "Gas Lantern",
      ja_JP: "\u30ac\u30b9\u30e9\u30f3\u30bf\u30f3",
    },
  },
  {
    id: "yasu_ride:headlight_switch",
    icon: "yasu_ride_headlight_switch",
    texture: "textures/items/yasu_ride/headlight_switch",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    names: {
      en_US: "Headlight Switch",
      ja_JP: "\u30d8\u30c3\u30c9\u30e9\u30a4\u30c8\u30b9\u30a4\u30c3\u30c1",
    },
  },
  {
    id: "yasu_ride:icebreaker_switch",
    icon: "yasu_ride_icebreaker_switch",
    texture: "textures/items/yasu_ride/icebreaker_switch",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    preview: {
      path: "docs/images/items/sportsboat-equipment/icebreaker_switch.png",
      size: 64,
    },
    names: {
      en_US: "Icebreaker Switch",
      ja_JP: "\u7815\u6c37\u30b9\u30a4\u30c3\u30c1",
    },
  },
  {
    id: "yasu_ride:low_chair_item",
    icon: "yasu_ride_low_chair_item",
    texture: "textures/items/yasu_ride/low_chair_item",
    iconSize: 32,
    stack: 16,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/low_chair.png",
      size: 128,
    },
    names: {
      en_US: "Low Chair",
      ja_JP: "\u30ed\u30fc\u30c1\u30a7\u30a2",
    },
  },
  {
    id: "yasu_ride:nav",
    icon: "yasu_ride_nav",
    texture: "textures/items/yasu_ride/nav",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "none",
    preview: {
      path: "docs/images/items/vehicle-switches/nav.png",
      size: 64,
    },
    names: {
      en_US: "Nav",
      ja_JP: "\u30ca\u30d3",
    },
  },
  {
    id: "yasu_ride:noga_chair_item",
    icon: "yasu_ride_noga_chair_item",
    texture: "textures/items/yasu_ride/noga_chair_item",
    iconSize: 32,
    stack: 16,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/noga_chair.png",
      size: 128,
    },
    names: {
      en_US: "Noga Chair",
      ja_JP: "\u30ce\u30ac\u30c1\u30a7\u30a2",
    },
  },
  {
    id: "yasu_ride:road_paver_switch",
    icon: "yasu_ride_road_paver_switch",
    texture: "textures/items/yasu_ride/road_paver_switch",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    preview: {
      path: "docs/images/items/building-tools/road_paver_switch.png",
      size: 64,
    },
    names: {
      en_US: "Road Paver",
      ja_JP: "\u30ed\u30fc\u30c9\u30da\u30fc\u30d0\u30fc",
    },
  },
  {
    id: "yasu_ride:roof_tent_item",
    icon: "yasu_ride_roof_tent_item",
    texture: "textures/items/yasu_ride/roof_tent_item",
    iconSize: 32,
    stack: 1,
    category: "items",
    use: false,
    recipe: "none",
    preview: {
      path: "docs/images/items/camping-gear/roof_tent.png",
      size: 128,
    },
    names: {
      en_US: "Roof Tent",
      ja_JP: "\u30eb\u30fc\u30d5\u30c6\u30f3\u30c8",
    },
  },
  {
    id: "yasu_ride:scooter_item",
    icon: "yasu_ride_scooter_item",
    texture: "textures/items/yasu_ride/scooter_item",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: false,
    recipe: "shaped",
    names: {
      en_US: "Scooter",
      ja_JP: "\u30b9\u30af\u30fc\u30bf\u30fc",
    },
  },
  {
    id: "yasu_ride:sofa_double_item",
    icon: "yasu_ride_sofa_double",
    texture: "textures/items/yasu_ride/sofa_double_item",
    iconSize: 32,
    stack: 1,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/sofa_double.png",
      size: 128,
    },
    names: {
      en_US: "Sofa (Double)",
      ja_JP: "\u30bd\u30d5\u30a1\uff082\u4eba\u639b\u3051\uff09",
    },
  },
  {
    id: "yasu_ride:sofa_single_item",
    icon: "yasu_ride_sofa_single",
    texture: "textures/items/yasu_ride/sofa_single_item",
    iconSize: 32,
    stack: 1,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/sofa_single.png",
      size: 128,
    },
    names: {
      en_US: "Sofa (Single)",
      ja_JP: "\u30bd\u30d5\u30a1\uff081\u4eba\u639b\u3051\uff09",
    },
  },
  {
    id: "yasu_ride:sportsboat_equipment_box",
    icon: "yasu_ride_sportsboat_equipment_box",
    texture: "textures/items/yasu_ride/sportsboat_equipment_box",
    iconSize: 16,
    stack: 1,
    category: "none",
    use: true,
    recipe: "none",
    preview: {
      path: "docs/images/items/sportsboat-equipment/sportsboat_equipment_box.png",
      size: 64,
    },
    names: {
      en_US: "Sports Boat Equipment Box",
      ja_JP: "\u8239\u306e\u88c5\u5099\u30dc\u30c3\u30af\u30b9",
    },
  },
  {
    id: "yasu_ride:sportsboat_item",
    icon: "yasu_ride_sportsboat_item",
    texture: "textures/items/yasu_ride/sportsboat_item",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shaped",
    names: {
      en_US: "Sports Boat",
      ja_JP: "\u30b9\u30dd\u30fc\u30c4\u30dc\u30fc\u30c8",
    },
  },
  {
    id: "yasu_ride:suv_item",
    icon: "yasu_ride_suv_item",
    texture: "textures/items/yasu_ride/suv_item",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: false,
    recipe: "shaped",
    names: {
      en_US: "SUV",
      ja_JP: "SUV",
    },
  },
  {
    id: "yasu_ride:tent_item",
    icon: "yasu_ride_tent_item",
    texture: "textures/items/yasu_ride/tent_item",
    iconSize: 32,
    stack: 1,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/tent.png",
      size: 128,
    },
    names: {
      en_US: "Tent",
      ja_JP: "\u30c6\u30f3\u30c8",
    },
  },
  {
    id: "yasu_ride:toilet_item",
    icon: "yasu_ride_toilet",
    texture: "textures/items/yasu_ride/toilet_item",
    iconSize: 32,
    stack: 1,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/toilet.png",
      size: 128,
    },
    names: {
      en_US: "Toilet",
      ja_JP: "\u30c8\u30a4\u30ec",
    },
  },
  {
    id: "yasu_ride:toolbox",
    icon: "yasu_ride_toolbox",
    texture: "textures/items/yasu_ride/toolbox",
    iconSize: 16,
    stack: 1,
    category: "none",
    use: true,
    recipe: "none",
    names: {
      en_US: "Ride Toolbox",
      ja_JP: "Ride \u9053\u5177\u7bb1",
    },
  },
  {
    id: "yasu_ride:washstand_item",
    icon: "yasu_ride_washstand",
    texture: "textures/items/yasu_ride/washstand_item",
    iconSize: 32,
    stack: 1,
    category: "items",
    use: false,
    recipe: "shaped",
    preview: {
      path: "docs/images/items/camping-gear/washstand.png",
      size: 128,
    },
    names: {
      en_US: "Washstand",
      ja_JP: "\u6d17\u9762\u53f0",
    },
  },
  {
    id: "yasu_ride:wide_blade_switch",
    icon: "yasu_ride_wide_blade_switch",
    texture: "textures/items/yasu_ride/wide_blade_switch",
    iconSize: 16,
    stack: 1,
    category: "items",
    use: true,
    recipe: "shapeless",
    preview: {
      path: "docs/images/items/building-tools/wide_blade_switch.png",
      size: 64,
    },
    names: {
      en_US: "Wide Blade",
      ja_JP: "\u30ef\u30a4\u30c9\u30d6\u30ec\u30fc\u30c9",
    },
  },
];

export function expectSingleStackUseItem(
  type: string,
  category = "items",
): void {
  const [namespace, name] = type.split(":");
  const item = JSON.parse(
    readFileSync(
      `packs/yasu_ride_bp/items/${namespace}/${name}.item.json`,
      "utf8",
    ),
  )["minecraft:item"];
  expect(item).toMatchObject({
    description: { identifier: type, menu_category: { category } },
    components: {
      "minecraft:icon": type.replace(":", "_"),
      "minecraft:max_stack_size": 1,
      "minecraft:use_modifiers": {
        use_duration: 0.1,
        movement_modifier: 1,
      },
      "minecraft:display_name": { value: `item.${type}.name` },
    },
  });
}
