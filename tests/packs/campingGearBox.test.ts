import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  GIFT_CONTENTS,
  GIFT_LORE,
} from "../../src/infrastructure/vehicle/bedrock/identifiers";
import { readLang } from "../support/lang";
import { jsonFiles } from "../support/packFiles";

const BP = "packs/yasu_ride_bp";
const RP = "packs/yasu_ride_rp";

const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));

describe("camping gear box (ADR 0093)", () => {
  it("holds the gear items of the spec, in spec order", () => {
    const spec: { id: string }[] = readJson("tools/camping_gear.json");
    expect(GIFT_CONTENTS.camping_gear_box).toEqual(
      spec.map((g) => `yasu_ride:${g.id}`),
    );
    expect(GIFT_CONTENTS.camping_gear_box).toHaveLength(spec.length);
    const items = new Set(
      jsonFiles(BP)
        .map(
          (json) =>
            (
              json["minecraft:item"] as {
                description?: { identifier?: string };
              }
            )?.description?.identifier,
        )
        .filter((id) => id !== undefined),
    );
    for (const typeId of GIFT_CONTENTS.camping_gear_box)
      expect(items.has(typeId)).toBe(true);
  });

  it("names the lore line in English", () => {
    const lang = readLang(`${RP}/texts/en_US.lang`);
    expect(lang.get(GIFT_LORE.camping_gear_box)).toBe("Camping gear");
  });

  it.each(["yasu_ride.lore.camping_gear"])(
    "translates %s into Japanese",
    (key) => {
      const value = readLang(`${RP}/texts/ja_JP.lang`).get(key);
      expect(value).toBeTruthy();
      expect(value).not.toBe(readLang(`${RP}/texts/en_US.lang`).get(key));
    },
  );

  it("requires stable Script API 2.2.0 or later for translated lore", () => {
    const dependencies: { module_name?: string; version: string }[] = readJson(
      `${BP}/manifest.json`,
    ).dependencies;
    const version = dependencies.find(
      ({ module_name }) => module_name === "@minecraft/server",
    )?.version;
    expect(version).toMatch(
      /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/,
    );
    const [major = 0, minor = 0] = (version ?? "").split(".").map(Number);
    expect(major > 2 || (major === 2 && minor >= 2)).toBe(true);
  });
});
