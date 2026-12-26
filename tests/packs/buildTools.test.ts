import { globSync, readFileSync } from "node:fs";
import { normalize } from "node:path";
import { describe, expect, it } from "vitest";
import { readRgbaPng } from "../support/png";

const BLOCK = "yasu_build:warp_block";
const GROUP = "yasu_build:building_tools";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
// Keep Japanese names escaped so only the translation file contains CJK text.
const JA = {
  [BLOCK]: "\u30ef\u30fc\u30d7\u30d6\u30ed\u30c3\u30af",
  [GROUP]: JSON.parse('"\\u5efa\\u7bc9\\u30c4\\u30fc\\u30eb"'),
};
const EN = {
  [BLOCK]: "Warp Block",
  [GROUP]: "Building Tools",
};

describe("Build control glyph icons", () => {
  const controls = [
    ["paste_rotate", 2],
    ["paste_place", 2],
    ["structure_placer", 1],
    ["build_undo", 2],
    ["spawn_glass", 1],
  ] as const;
  const icon = (name: string) =>
    readRgbaPng(`packs/yasu_ride_rp/textures/items/yasu_build/${name}.png`);
  const pixelAt = (pixels: Uint8Array, x: number, y: number) =>
    Array.from(pixels.subarray((y * 16 + x) * 4, (y * 16 + x) * 4 + 4));
  const yellow = [250, 190, 20, 255];
  const black = [0, 0, 0, 255];

  it.each(controls)(
    "%s is a black glyph on a full yellow tile",
    (name, margin) => {
      const { pixels } = icon(name);
      for (const [x, y] of [
        [0, 0],
        [15, 0],
        [0, 15],
        [15, 15],
      ] as const) {
        expect(pixelAt(pixels, x, y)).toEqual(yellow);
      }
      const innerEnd = 16 - margin;
      const glyph: number[][] = [];
      const wandGlyph: number[][] = [];
      const wand = icon("selection_wand");
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const pixel = pixelAt(pixels, x, y);
          expect([yellow, black]).toContainEqual(pixel);
          if (x >= margin && x < innerEnd && y >= margin && y < innerEnd) {
            glyph.push(pixel);
            wandGlyph.push(pixelAt(wand.pixels, x, y));
          } else {
            expect(pixel).toEqual(yellow);
          }
        }
      }
      expect(glyph).toContainEqual(black);
      expect(glyph).not.toEqual(wandGlyph);
    },
  );

  it.each(controls)("%s differs from the other controls and wand", (name) => {
    for (const other of [
      ...controls.map(([control]) => control),
      "selection_wand",
    ]) {
      if (other !== name)
        expect(icon(name).pixels).not.toEqual(icon(other).pixels);
    }
  });
});

describe("Building Tools recipes and names", () => {
  it("gives Structure Placer ingredients distinct from every other recipe", () => {
    const path = normalize(
      "packs/yasu_ride_bp/recipes/yasu_build/structure_placer.recipe.json",
    );
    const placer = read(path)["minecraft:recipe_shapeless"];
    const ingredientIds = (ingredients: { item?: string; tag?: string }[]) =>
      ingredients.map((ingredient) => ingredient.item ?? ingredient.tag).sort();
    const expected = ingredientIds(placer.ingredients);
    const paths = globSync("packs/yasu_ride_bp/recipes/**/*.json");
    expect(paths).toContain(path);
    expect(paths.length).toBeGreaterThan(1);
    for (const otherPath of paths) {
      if (otherPath === path) continue;
      const recipe = read(otherPath);
      const shaped = recipe["minecraft:recipe_shaped"];
      const ingredients = shaped
        ? [...shaped.pattern.join("").replaceAll(" ", "")].map(
            (symbol) => shaped.key[symbol],
          )
        : recipe["minecraft:recipe_shapeless"].ingredients;
      expect(ingredientIds(ingredients), otherPath).not.toEqual(expected);
    }
  });

  it.each([
    ["selection_wand", ["minecraft:copper_ingot", "minecraft:stick"]],
    ["paste_rotate", ["minecraft:flint", "minecraft:stick"]],
    ["paste_place", ["minecraft:clay_ball", "minecraft:stick"]],
    ["structure_placer", ["minecraft:copper_ingot", "minecraft:paper"]],
    ["build_undo", ["minecraft:slime_ball", "minecraft:stick"]],
    ["spawn_glass", ["minecraft:glass", "minecraft:stick"]],
    ["warp_tool", ["minecraft:compass", "minecraft:copper_ingot"]],
    [
      "warp_block",
      ["minecraft:ender_pearl", "minecraft:iron_ingot", "minecraft:redstone"],
    ],
  ])("crafts %s from its specified ingredients", (name, items) => {
    const recipe = read(
      `packs/yasu_ride_bp/recipes/yasu_build/${name}.recipe.json`,
    )["minecraft:recipe_shapeless"];
    expect(
      recipe.ingredients.map((i: { item: string }) => i.item).sort(),
    ).toEqual(items);
  });

  it.each([
    ["en_US", EN],
    ["ja_JP", JA],
  ])(
    "names the block and group and localizes paste messages in %s",
    (locale, names) => {
      const values = new Map(
        readFileSync(`packs/yasu_ride_rp/texts/${locale}.lang`, "utf8")
          .split("\n")
          .map((line) => {
            const i = line.indexOf("=");
            return [line.slice(0, i), line.slice(i + 1)];
          }),
      );
      expect(values.get("yasu_build.message.paste_inactive")).toBe(
        locale === "en_US"
          ? "Copy something first."
          : "\u5148\u306b\u4f55\u304b\u3092\u30b3\u30d4\u30fc\u3057\u3066\u304f\u3060\u3055\u3044\u3002",
      );
      const tapPosition =
        locale === "en_US"
          ? "Tap a block to choose where to paste."
          : "\u8cbc\u308a\u4ed8\u3051\u308b\u5834\u6240\u306e\u30d6\u30ed\u30c3\u30af\u3092\u30bf\u30c3\u30d7";
      expect(values.get("yasu_build.message.paste_tap_position")).toBe(
        tapPosition,
      );
      const hints =
        locale === "en_US"
          ? {
              paste_ready:
                "%sx%sx%s (%s blocks) | Rotation %s° | Tap a block (press the air for the menu)",
              paste_aimed:
                "%sx%sx%s (%s blocks) | Rotation %s° | Tap the yellow mark again to paste (press the air for the menu)",
              place_tap_position:
                "Tap a block to show the structure in front of you.",
              place_shown:
                "%s %sx%sx%s | Press the air and choose Place here | Tap a block to move it in front of you",
              place_hidden:
                "%s %sx%sx%s | Tap a block to show it in front of you | Press the air for the menu",
            }
          : {
              paste_ready:
                "%sx%sx%s\uff08%s\u30d6\u30ed\u30c3\u30af\uff09 | \u56de\u8ee2 %s° | \u30d6\u30ed\u30c3\u30af\u3092\u30bf\u30c3\u30d7\uff08\u7a7a\u4e2d\u3092\u9577\u62bc\u3057\u3067\u30e1\u30cb\u30e5\u30fc\uff09",
              paste_aimed:
                "%sx%sx%s\uff08%s\u30d6\u30ed\u30c3\u30af\uff09 | \u56de\u8ee2 %s° | \u9ec4\u8272\u306e\u5370\u3092\u518d\u30bf\u30c3\u30d7\u3067\u8cbc\u308a\u4ed8\u3051\uff08\u7a7a\u4e2d\u3092\u9577\u62bc\u3057\u3067\u30e1\u30cb\u30e5\u30fc\uff09",
              place_tap_position:
                "\u30d6\u30ed\u30c3\u30af\u3092\u30bf\u30c3\u30d7\u3059\u308b\u3068\u76ee\u306e\u524d\u306b\u8868\u793a",
              place_shown:
                "%s %sx%sx%s | \u7a7a\u4e2d\u3092\u9577\u62bc\u3057\u3057\u3066\u300c\u3053\u3053\u306b\u8a2d\u7f6e\u300d | \u30bf\u30c3\u30d7\u3067\u76ee\u306e\u524d\u3078\u79fb\u52d5",
              place_hidden:
                "%s %sx%sx%s | \u30bf\u30c3\u30d7\u3067\u76ee\u306e\u524d\u306b\u8868\u793a | \u7a7a\u4e2d\u3092\u9577\u62bc\u3057\u3067\u30e1\u30cb\u30e5\u30fc",
            };
      for (const [key, hint] of Object.entries(hints))
        expect(values.get(`yasu_build.message.${key}`)).toBe(hint);
      expect(values.get(`tile.${BLOCK}.name`)).toBe(names[BLOCK]);
      expect(values.get(GROUP)).toBe(names[GROUP]);
    },
  );
});

describe("Build particles", () => {
  const rp = "packs/yasu_ride_rp";
  const particle = (name: string) =>
    read(`${rp}/particles/yasu_build/${name}.particle.json`).particle_effect;
  const texture = "textures/yasu_build/marker_particle";

  it("draws endpoints as thin edge-aligned lines at full tint", () => {
    expect(
      read(`${rp}/particles/yasu_build/marker.particle.json`).format_version,
    ).toBe("1.20.0");
    const marker = particle("marker");
    expect(marker.description.basic_render_parameters).toEqual({
      material: "particles_alpha",
      texture,
    });
    expect(
      marker.components["minecraft:particle_appearance_billboard"],
    ).toMatchObject({
      facing_camera_mode: "lookat_direction",
      direction: {
        mode: "custom",
        custom_direction: ["v.direction.x", "v.direction.y", "v.direction.z"],
      },
      size: ["v.length * 0.5 + 0.015", 0.015],
      uv: {
        texture_width: 16,
        texture_height: 16,
        uv: [0, 0],
        uv_size: [16, 16],
      },
    });
    expect(marker.components).not.toHaveProperty(
      "minecraft:particle_appearance_lighting",
    );
    const { width, height, pixels } = readRgbaPng(`${rp}/${texture}.png`);
    expect([width, height]).toEqual([16, 16]);
    expect(pixels).toEqual(Buffer.alloc(16 * 16 * 4, 255));
  });

  it("keeps the larger outline on the vanilla particle sheet", () => {
    const outline = particle("outline");
    expect(outline.description.basic_render_parameters.texture).toBe(
      "textures/particle/particles",
    );
    expect(
      outline.components["minecraft:particle_appearance_billboard"].size,
    ).toEqual([0.3, 0.3]);
  });
});
