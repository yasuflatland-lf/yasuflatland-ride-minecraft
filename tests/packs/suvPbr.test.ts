import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAINTS } from "../../src/domain/shared/paint";
import { readRgbaPng } from "../support/png";

const directory = "packs/yasu_ride_rp/textures/entity/yasu_ride";
const image = (stem: string) => readRgbaPng(`${directory}/${stem}.png`);

function textureSet(name: string): Record<string, string | number[]> {
  return JSON.parse(
    readFileSync(`${directory}/${name}.texture_set.json`, "utf8"),
  )["minecraft:texture_set"];
}

describe("SUV paint texture sets", () => {
  it.each(PAINTS)("%s uses the uniform dielectric paint finish", (paint) => {
    const name = paint === "khaki" ? "suv" : `suv_${paint}`;
    expect(textureSet(name)).toEqual({
      color: name,
      metalness_emissive_roughness: [0, 0, 90],
    });
  });

  it.each(PAINTS)("%s shares the fixed MER and relief map", (paint) => {
    const name = paint === "khaki" ? "suv_fixed" : `suv_fixed_${paint}`;
    expect(textureSet(name)).toEqual({
      color: name,
      metalness_emissive_roughness: "suv_mer",
      heightmap: "suv_heightmap",
    });
  });

  it("retains flat relief and the glow swatch emission on the fixed pass", () => {
    const color = image("suv_fixed");
    const mer = image("suv_mer");
    const relief = image("suv_heightmap");
    for (const companion of [mer, relief])
      expect([companion.width, companion.height]).toEqual([
        color.width,
        color.height,
      ]);
    const emissive = new Set<number>();
    for (let i = 0; i < mer.pixels.length; i += 4) {
      if (mer.pixels[i + 1]) emissive.add(color.pixels.readUInt32BE(i));
      if (relief.pixels[i + 3])
        expect(relief.pixels.readUInt32BE(i)).toBe(0x808080ff);
    }
    expect(emissive).toEqual(new Set([0x50aaff28]));
    expect(textureSet("suv_lit")).toEqual({
      color: "suv_lit",
      metalness_emissive_roughness: "suv_lit_mer",
    });
  });
});
