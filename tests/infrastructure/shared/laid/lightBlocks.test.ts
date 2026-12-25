import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  isLightBlock,
  LIGHT_BLOCK,
  lightBlockId,
  lightLevelOf,
} from "../../../../src/infrastructure/shared/laid/lightBlocks";

describe("light blocks", () => {
  it("keeps the full-brightness block id", () => {
    expect(LIGHT_BLOCK).toBe("minecraft:light_block_15");
    expect(LIGHT_BLOCK).toBe(lightBlockId(15));
  });

  it("round-trips every valid light level", () => {
    for (let n = 0; n <= 15; n++) {
      expect(lightBlockId(n)).toBe(`minecraft:light_block_${n}`);
      expect(isLightBlock({ typeId: lightBlockId(n) })).toBe(true);
      expect(lightLevelOf(lightBlockId(n))).toBe(n);
    }
  });

  it("reads no level from other blocks or malformed light ids", async () => {
    await fc.assert(
      fc.property(fc.string(), (typeId) => {
        fc.pre(!isLightBlock({ typeId }));
        expect(lightLevelOf(typeId)).toBeUndefined();
      }),
    );
    for (const suffix of ["", "_", "_01", "_16", "_-1", "_2.5", "_4x"])
      expect(lightLevelOf(`minecraft:light_block${suffix}`)).toBeUndefined();
  });

  it("rejects integer levels outside the allowed range", async () => {
    await fc.assert(
      fc.property(
        fc.integer().filter((n) => n < 0 || n > 15),
        (n) => {
          expect(() => lightBlockId(n)).toThrow(RangeError);
        },
      ),
    );
  });

  it("rejects non-integer levels", async () => {
    await fc.assert(
      fc.property(
        fc.double().filter((n) => !Number.isInteger(n)),
        (n) => {
          expect(() => lightBlockId(n)).toThrow(RangeError);
        },
      ),
    );
    expect(() => lightBlockId(Number.NaN)).toThrow(RangeError);
  });

  it("recognizes the bare light block id", () => {
    expect(isLightBlock({ typeId: "minecraft:light_block" })).toBe(true);
  });

  it.each([
    "minecraft:air",
    "minecraft:stone",
    "minecraft:light_gray_wool",
    "yasu_ride:camper_ceiling",
    "minecraft:glowstone",
  ])("does not treat %s as a light block", (typeId) => {
    expect(isLightBlock({ typeId })).toBe(false);
  });

  it("rejects every string without the light block prefix", async () => {
    await fc.assert(
      fc.property(
        fc.string().filter((s) => !s.startsWith("minecraft:light_block")),
        (typeId) => {
          expect(isLightBlock({ typeId })).toBe(false);
        },
      ),
    );
  });

  it("rejects strings that hold the light block prefix anywhere but the start", async () => {
    await fc.assert(
      fc.property(
        fc
          .tuple(fc.string({ minLength: 1 }), fc.string())
          .map(([pre, post]) => `${pre}minecraft:light_block${post}`)
          .filter((s) => !s.startsWith("minecraft:light_block")),
        (typeId) => {
          expect(isLightBlock({ typeId })).toBe(false);
        },
      ),
    );
  });
});
