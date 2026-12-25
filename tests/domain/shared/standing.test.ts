import * as fc from "fast-check";
import { expect, it } from "vitest";
import { CLEARABLE_DECORATIONS } from "../../../src/domain/shared/decorations";
import {
  bodyOpen,
  floorHolds,
  isCover,
  isStandable,
  SEAT_STAND_POLICY,
  STAND_HAZARDS,
  type StandPolicy,
  type StandSample,
} from "../../../src/domain/shared/standing";
import { WARP_LANDING_POLICY } from "../../../src/domain/warp/landing";

const air: StandSample = {
  typeId: "minecraft:air",
  isAir: true,
  isLiquid: false,
  solidTop: false,
};
const stone: StandSample = {
  typeId: "minecraft:stone",
  isAir: false,
  isLiquid: false,
  solidTop: true,
};
const policy: StandPolicy = {
  body: "nonSolid",
  floor: "block",
  hazards: new Set(),
  rejectDecorationFloor: false,
};

const liquid = fc
  .constantFrom("minecraft:water", "minecraft:lava", "minecraft:flowing_lava")
  .map((typeId) => ({ ...stone, typeId, isLiquid: true, solidTop: false }));
const hazards = fc.constantFrom(...STAND_HAZARDS).map((typeId) => ({
  ...stone,
  typeId,
  isLiquid: typeId.endsWith("lava"),
  solidTop: typeId === "minecraft:cactus" || typeId === "minecraft:magma",
}));
const plants = [...CLEARABLE_DECORATIONS].filter(
  (id) => id !== "minecraft:snow_layer",
);
const decoration = fc.oneof(
  fc.constantFrom(...plants).map((typeId) => ({
    ...stone,
    typeId,
    solidTop: false,
  })),
  fc.integer({ min: 0, max: 7 }).map((snowHeight) => ({
    ...stone,
    typeId: "minecraft:snow_layer",
    snowHeight,
    solidTop: false,
  })),
);
const arbitraryFlags = fc.record({
  typeId: fc.constantFrom(
    "minecraft:light_block_15",
    "minecraft:white_carpet",
    "minecraft:torch",
    ...STAND_HAZARDS,
    ...plants,
  ),
  isAir: fc.boolean(),
  isLiquid: fc.boolean(),
  solidTop: fc.boolean(),
});
const passableBlock = fc
  .constantFrom(
    "minecraft:light_block_15",
    "minecraft:white_carpet",
    "minecraft:torch",
  )
  .map((typeId) => ({ ...stone, typeId, solidTop: false }));
const body = fc.oneof(
  { weight: 12, arbitrary: fc.constant(air) },
  { weight: 3, arbitrary: passableBlock },
  { weight: 2, arbitrary: decoration },
  fc.constant(stone),
  liquid,
  hazards,
  fc.constant(undefined),
  arbitraryFlags,
);
const floor = fc.oneof(
  { weight: 10, arbitrary: fc.constant(stone) },
  { weight: 5, arbitrary: decoration },
  { weight: 3, arbitrary: passableBlock },
  { weight: 2, arbitrary: hazards },
  { weight: 2, arbitrary: liquid },
  fc.constant(air),
  fc.constant(undefined),
  arbitraryFlags,
);
const sample = fc.oneof(body, floor);

it("preserves the original seat and warp decisions for each triple", async () => {
  await fc.assert(
    fc.property(body, body, floor, (feet, head, floor) => {
      const usable = (block: StandSample | undefined) =>
        block !== undefined && !STAND_HAZARDS.has(block.typeId);
      const dryFloor =
        floor !== undefined && usable(floor) && !floor.isAir && !floor.isLiquid;
      const passable = (block: StandSample | undefined) =>
        block !== undefined &&
        usable(block) &&
        (block.isAir || (!block.isLiquid && !block.solidTop));

      expect(isStandable(feet, head, floor, SEAT_STAND_POLICY)).toBe(
        dryFloor &&
          !CLEARABLE_DECORATIONS.has(floor.typeId) &&
          usable(feet) &&
          feet?.isAir === true &&
          usable(head) &&
          head?.isAir === true,
      );
      expect(isStandable(feet, head, floor, WARP_LANDING_POLICY)).toBe(
        dryFloor && floor.solidTop && passable(feet) && passable(head),
      );
    }),
  );
});

it.each([...STAND_HAZARDS, "minecraft:sweet_berry_bush"])(
  "excludes %s from cover even without a hazard filter",
  (typeId) => {
    expect(isCover({ ...stone, typeId, solidTop: false })).toBe(false);
  },
);

it("accepts every open air cell under the other body classes", async () => {
  await fc.assert(
    fc.property(sample, (block) => {
      if (!bodyOpen(block, { ...policy, body: "air" })) return;
      for (const body of ["airOrLight", "nonSolid", "cover"] as const) {
        expect(bodyOpen(block, { ...policy, body })).toBe(true);
      }
    }),
    { examples: [[{ ...air, typeId: "minecraft:sweet_berry_bush" }]] },
  );
});

it("accepts every solid top as a block floor", async () => {
  await fc.assert(
    fc.property(sample, (block) => {
      if (floorHolds(block, { ...policy, floor: "solidTop" })) {
        expect(floorHolds(block, policy)).toBe(true);
      }
    }),
  );
});

it("applies the extra opening and hazard veto in every body class", () => {
  const alsoOpen = (id: string) => id === stone.typeId;
  for (const body of ["air", "airOrLight", "nonSolid", "cover"] as const) {
    const extended = { ...policy, body, alsoOpen };
    expect(bodyOpen(stone, extended)).toBe(true);
    expect(
      bodyOpen(stone, { ...extended, hazards: new Set([stone.typeId]) }),
    ).toBe(false);
    expect(bodyOpen(undefined, extended)).toBe(false);
  }
});

it("allows a missing floor only when no floor is required", () => {
  expect(isStandable(air, air, undefined, { ...policy, floor: "none" })).toBe(
    true,
  );
  for (const floor of ["block", "solidTop", "ground"] as const) {
    expect(floorHolds(undefined, { ...policy, floor })).toBe(false);
  }
  expect(isStandable(undefined, air, stone, policy)).toBe(false);
  expect(isStandable(air, undefined, stone, policy)).toBe(false);
});

it("can reject clearable decorations specifically as floors", () => {
  for (const typeId of CLEARABLE_DECORATIONS) {
    const decoration = { ...air, typeId, isAir: false };
    const rejectDecorationFloor = { ...policy, rejectDecorationFloor: true };
    expect(isStandable(air, air, decoration, policy)).toBe(true);
    expect(isStandable(air, air, decoration, rejectDecorationFloor)).toBe(
      false,
    );
    expect(
      isStandable(decoration, decoration, stone, rejectDecorationFloor),
    ).toBe(true);
  }
});

it("shares the same hazards between seat exits and warp landings", () => {
  expect(SEAT_STAND_POLICY.hazards).toBe(STAND_HAZARDS);
  expect(WARP_LANDING_POLICY.hazards).toBe(STAND_HAZARDS);
});

it("rejects every hazard at the feet, head or floor under both policies", () => {
  for (const typeId of STAND_HAZARDS) {
    for (const policy of [SEAT_STAND_POLICY, WARP_LANDING_POLICY]) {
      expect(isStandable({ ...air, typeId }, air, stone, policy)).toBe(false);
      expect(isStandable(air, { ...air, typeId }, stone, policy)).toBe(false);
      expect(isStandable(air, air, { ...stone, typeId }, policy)).toBe(false);
    }
  }
});
