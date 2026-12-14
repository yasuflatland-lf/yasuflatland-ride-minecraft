import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { expectSingleStackUseItem } from "../support/itemContract";
import { readRgbaPng } from "../support/png";

const WAND = "yasu_build:selection_wand";
const ROTATE = "yasu_build:paste_rotate";
const PLACE = "yasu_build:paste_place";
const UNDO = "yasu_build:build_undo";
const SPAWN_GLASS = "yasu_build:spawn_glass";
const TOOL = "yasu_build:warp_tool";
const BLOCK = "yasu_build:warp_block";
const GROUP = "yasu_build:building_tools";

const read = (p: string) => JSON.parse(readFileSync(p, "utf8"));
// Keep Japanese names escaped so only the translation file contains CJK text.
const JA = {
  [ROTATE]: "\u8cbc\u308a\u4ed8\u3051\u56de\u8ee2",
  [PLACE]: "\u8cbc\u308a\u4ed8\u3051\u914d\u7f6e",
  [UNDO]: "\u30d3\u30eb\u30c9\u53d6\u308a\u6d88\u3057",
  [SPAWN_GLASS]: "\u30ac\u30e9\u30b9\u8a2d\u7f6e",
  [TOOL]: "\u30ef\u30fc\u30d7\u30c4\u30fc\u30eb",
  [BLOCK]: "\u30ef\u30fc\u30d7\u30d6\u30ed\u30c3\u30af",
  [WAND]: JSON.parse('"\\u7bc4\\u56f2\\u9078\\u629e\\u30ef\\u30f3\\u30c9"'),
  [GROUP]: JSON.parse('"\\u5efa\\u7bc9\\u30c4\\u30fc\\u30eb"'),
};
const EN = {
  [ROTATE]: "Paste Rotate",
  [PLACE]: "Paste Place",
  [UNDO]: "Build Undo",
  [SPAWN_GLASS]: "Spawn Glass",
  [TOOL]: "Warp Tool",
  [BLOCK]: "Warp Block",
  [WAND]: "Selection Wand",
  [GROUP]: "Building Tools",
};

describe.each([
  ["selection_wand", WAND],
  ["paste_rotate", ROTATE],
  ["paste_place", PLACE],
  ["build_undo", UNDO],
  ["spawn_glass", SPAWN_GLASS],
  ["warp_tool", TOOL],
])("the %s item", (name, type) => {
  it("is a single-stack item with its icon and display name", () => {
    expectSingleStackUseItem(type);
  });

  it("registers its icon in the item atlas", () => {
    expect(
      read("packs/yasu_ride_rp/textures/item_texture.json").texture_data[
        `yasu_build_${name}`
      ],
    ).toEqual({ textures: `textures/items/yasu_build/${name}` });
  });
});

describe("Build control glyph icons", () => {
  const controls = [
    ["paste_rotate", 2],
    ["paste_place", 2],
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
      const { width, height, pixels } = icon(name);
      expect([width, height]).toEqual([16, 16]);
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
  it.each([
    ["selection_wand", WAND, ["minecraft:copper_ingot", "minecraft:stick"]],
    ["paste_rotate", ROTATE, ["minecraft:flint", "minecraft:stick"]],
    ["paste_place", PLACE, ["minecraft:clay_ball", "minecraft:stick"]],
    ["build_undo", UNDO, ["minecraft:slime_ball", "minecraft:stick"]],
    ["spawn_glass", SPAWN_GLASS, ["minecraft:glass", "minecraft:stick"]],
    ["warp_tool", TOOL, ["minecraft:compass", "minecraft:copper_ingot"]],
    [
      "warp_block",
      BLOCK,
      ["minecraft:ender_pearl", "minecraft:iron_ingot", "minecraft:redstone"],
    ],
  ])("crafts %s from its specified ingredients", (name, type, items) => {
    const recipe = read(
      `packs/yasu_ride_bp/recipes/yasu_build/${name}.recipe.json`,
    )["minecraft:recipe_shapeless"];
    expect(recipe.description.identifier).toBe(type);
    expect(recipe.tags).toEqual(["crafting_table"]);
    expect(recipe.unlock).toEqual({ context: "AlwaysUnlocked" });
    expect(recipe.result).toEqual({ item: type, count: 1 });
    expect(
      recipe.ingredients.map((i: { item: string }) => i.item).sort(),
    ).toEqual(items);
  });

  it.each([
    ["en_US", EN],
    ["ja_JP", JA],
  ])("names the tools, block and group in %s", (locale, names) => {
    const values = new Map(
      readFileSync(`packs/yasu_ride_rp/texts/${locale}.lang`, "utf8")
        .split("\n")
        .map((line) => {
          const i = line.indexOf("=");
          return [line.slice(0, i), line.slice(i + 1)];
        }),
    );
    expect(values.get(`item.${ROTATE}.name`)).toBe(names[ROTATE]);
    expect(values.get(`item.${PLACE}.name`)).toBe(names[PLACE]);
    expect(values.get(`item.${UNDO}.name`)).toBe(names[UNDO]);
    expect(values.get(`item.${SPAWN_GLASS}.name`)).toBe(names[SPAWN_GLASS]);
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
    expect(values.get("yasu_build.message.paste_ready")).toContain(
      tapPosition.replace(/\.$/, ""),
    );
    expect(
      values.get("yasu_build.message.paste_ready")?.match(/%s/g),
    ).toHaveLength(5);
    expect(values.get(`item.${WAND}.name`)).toBe(names[WAND]);
    expect(values.get(`item.${TOOL}.name`)).toBe(names[TOOL]);
    expect(values.get(`tile.${BLOCK}.name`)).toBe(names[BLOCK]);
    expect(values.get(GROUP)).toBe(names[GROUP]);
  });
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
