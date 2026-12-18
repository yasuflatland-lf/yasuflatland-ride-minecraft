import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BLADE_SWITCH,
  ROAD_PAVER_SWITCH,
  WIDE_BLADE_SWITCH,
} from "../../src/domain/vehicle/kinds/bulldozer/equipment";
import { ICEBREAKER_SWITCH } from "../../src/domain/vehicle/kinds/sportsboat/equipment";

const BP = "packs/yasu_ride_bp";
const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

const switches = [
  {
    id: BLADE_SWITCH.item,
    name: "Blade Up/Down",
    ingredients: ["lever", "iron_ingot"],
    vehicle: "bulldozer",
    screens: [
      ["down", "DOWN"],
      ["up", "UP"],
    ],
  },
  {
    id: WIDE_BLADE_SWITCH.item,
    name: "Wide Blade",
    ingredients: ["lever", "iron_ingot", "iron_ingot"],
    vehicle: "bulldozer",
    screens: [
      ["normal", "NORM"],
      ["wide", "WIDE"],
    ],
  },
  {
    id: ROAD_PAVER_SWITCH.item,
    name: "Road Paver",
    ingredients: ["lever", "iron_ingot", "cobblestone"],
    vehicle: "bulldozer",
    screens: [
      ["off", "OFF"],
      ["on", "ON"],
    ],
  },
  {
    id: ICEBREAKER_SWITCH.item,
    name: "Icebreaker Switch",
    ingredients: ["lever", "iron_ingot", "packed_ice"],
    vehicle: "sportsboat",
    screens: [
      ["off", "OFF"],
      ["on", "ON"],
    ],
  },
];

describe.each(switches)(
  "$name switch",
  ({ id, ingredients, vehicle, screens }) => {
    it("crafts from the specified shapeless ingredients", () => {
      const recipe = read(`${BP}/recipes/yasu_ride/${id}.recipe.json`)[
        "minecraft:recipe_shapeless"
      ];
      expect(
        recipe.ingredients.map(({ item }: { item: string }) => item).sort(),
      ).toEqual(ingredients.map((item) => `minecraft:${item}`).sort());
    });

    it("defines the named monitor screens", () => {
      expect(
        read("tools/monitor_screens.json")[vehicle].filter(
          (screen: { item: string }) => screen.item === id,
        ),
      ).toEqual(screens.map(([state, label]) => ({ item: id, state, label })));
    });
  },
);
