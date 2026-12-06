import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { readRgbaPng } from "../support/png";
import { readGrayscaleTga } from "../support/tga";

const RP = "packs/yasu_ride_rp";
const pieces: { id: string }[] = JSON.parse(
  readFileSync("tools/wardrobe.json", "utf8"),
);

function expectNormalizedMask(original: Buffer, mask: Buffer) {
  expect(mask.length).toBe(original.length);
  const luminances: number[] = [];
  let brightest = 0;
  for (let i = 0; i < original.length; i += 4) {
    const luminance =
      2126 * original.readUInt8(i) +
      7152 * original.readUInt8(i + 1) +
      722 * original.readUInt8(i + 2);
    luminances.push(luminance);
    if (original.readUInt8(i + 3) > 0)
      brightest = Math.max(brightest, luminance);
  }
  expect(brightest).toBeGreaterThan(0);
  let maskHighlight = 0;
  for (const [pixel, luminance] of luminances.entries()) {
    const i = 4 * pixel;
    const gray = mask.readUInt8(i);
    const alpha = original.readUInt8(i + 3);
    expect([...mask.subarray(i + 1, i + 4)], `pixel ${pixel}`).toEqual([
      gray,
      gray,
      alpha,
    ]);
    if (alpha === 0) continue;
    expect(
      Math.abs(gray * brightest - 255 * luminance),
      `brightness of pixel ${pixel}`,
    ).toBeLessThanOrEqual(brightest / 2);
    maskHighlight = Math.max(maskHighlight, gray);
  }
  expect(maskHighlight).toBe(255);
}

it("preserves dye, enchantment, trim, and invisibility in the shared wardrobe controller", () => {
  const file = JSON.parse(
    readFileSync(`${RP}/render_controllers/yasu_ride/wardrobe.rc.json`, "utf8"),
  );
  expect(
    file.render_controllers["controller.render.yasu_ride.wardrobe"],
  ).toEqual({
    geometry: "Geometry.default",
    materials: [
      {
        "*": "variable.is_enchanted ? (v.is_dyed ? Material.dyed_enchanted : Material.enchanted) : (v.is_dyed ? Material.dyed : Material.default)",
      },
    ],
    textures: [
      "variable.has_trim ? variable.trim_path : (v.is_dyed ? Texture.dyed : Texture.default)",
      "Texture.enchanted",
    ],
    part_visibility: [{ "*": "!v.hide" }],
  });
});

it("normalizes the whole 128x128 wardrobe dye atlas while preserving every alpha value", () => {
  const path = `${RP}/textures/entity/yasu_ride/wardrobe`;
  const atlas = readRgbaPng(`${path}.png`);
  const dyed = readGrayscaleTga(`${path}_dyed.tga`);
  expect([atlas.width, atlas.height, dyed.width, dyed.height]).toEqual([
    128, 128, 128, 128,
  ]);
  expectNormalizedMask(atlas.pixels, dyed.pixels);
});

it.each(pieces)(
  "provides a normalized, silhouette-matched 16x16 dyed PNG icon for $id",
  ({ id }) => {
    const path = `${RP}/textures/items/yasu_ride/${id}`;
    const original = readRgbaPng(`${path}.png`);
    const dyed = readRgbaPng(`${path}_dyed.png`);
    expect([original.width, original.height, dyed.width, dyed.height]).toEqual([
      16, 16, 16, 16,
    ]);
    expectNormalizedMask(original.pixels, dyed.pixels);
  },
);
