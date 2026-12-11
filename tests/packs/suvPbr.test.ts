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

const reliefKeys = ["heightmap", "normal"];
const khakiFixedSet = textureSet("suv_fixed");
const reliefKind =
  reliefKeys.find((key) => key in khakiFixedSet) ?? "heightmap";
const reliefName = `suv_${reliefKind}`;
const flatRelief =
  reliefKind === "heightmap" ? [128, 128, 128, 255] : [128, 128, 255, 255];
const GLOW_COLOR = 0x50aaff28;
const GLOW_EMISSIVE = 215;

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
    const set = textureSet(name);
    expect(reliefKeys.filter((key) => key in set)).toEqual([reliefKind]);
    expect(set).toEqual({
      color: name,
      metalness_emissive_roughness: "suv_mer",
      [reliefKind]: reliefName,
    });
  });

  it("retains flat relief and the glow swatch emission on the fixed pass", () => {
    const color = image("suv_fixed");
    const mer = image("suv_mer");
    const relief = image(reliefName);
    for (const companion of [mer, relief])
      expect([companion.width, companion.height]).toEqual([
        color.width,
        color.height,
      ]);
    const glowEmission = new Set<number>();
    const otherEmission = new Set<number>();
    for (let i = 0; i < mer.pixels.length; i += 4) {
      const emission = mer.pixels[i + 1] as number;
      if (color.pixels.readUInt32BE(i) === GLOW_COLOR)
        glowEmission.add(emission);
      else otherEmission.add(emission);
      if (relief.pixels[i + 3])
        expect([...relief.pixels.subarray(i, i + 4)]).toEqual(flatRelief);
    }
    expect(glowEmission).toEqual(new Set([GLOW_EMISSIVE]));
    expect(otherEmission).toEqual(new Set([0]));
    expect(reliefKeys.filter((key) => key in textureSet("suv_lit"))).toEqual(
      [],
    );
    expect(textureSet("suv_lit")).toEqual({
      color: "suv_lit",
      metalness_emissive_roughness: "suv_lit_mer",
    });
  });
});
