import * as fc from "fast-check";
import { expect, it } from "vitest";
import { CLEARABLE_DECORATIONS } from "../../../src/domain/shared/decorations";
import {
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
  allowPassableBody: true,
  hazards: new Set(),
  rejectDecorationFloor: false,
  requireSolidFloor: false,
};

it("always requires a dry, non-air floor and applies the support policy", async () => {
  await fc.assert(
    fc.property(
      fc.record({
        isAir: fc.boolean(),
        isLiquid: fc.boolean(),
        solidTop: fc.boolean(),
      }),
      fc.boolean(),
      (flags, requireSolidFloor) => {
        expect(
          isStandable(
            air,
            air,
            { ...stone, ...flags },
            {
              ...policy,
              requireSolidFloor,
            },
          ),
        ).toBe(
          !flags.isAir &&
            !flags.isLiquid &&
            (!requireSolidFloor || flags.solidTop),
        );
      },
    ),
  );
});

it("applies the body policy to both feet and head", async () => {
  await fc.assert(
    fc.property(
      fc.record({
        isAir: fc.boolean(),
        isLiquid: fc.boolean(),
        solidTop: fc.boolean(),
      }),
      fc.boolean(),
      (flags, allowPassableBody) => {
        const body = { ...air, ...flags };
        const bodyPolicy = { ...policy, allowPassableBody };
        const clear =
          flags.isAir ||
          (allowPassableBody && !flags.isLiquid && !flags.solidTop);
        expect(isStandable(body, air, stone, bodyPolicy)).toBe(clear);
        expect(isStandable(air, body, stone, bodyPolicy)).toBe(clear);
      },
    ),
  );
});

it("can reject clearable decorations specifically as floors", async () => {
  await fc.assert(
    fc.property(fc.constantFrom(...CLEARABLE_DECORATIONS), (typeId) => {
      const decoration = { ...air, typeId, isAir: false };
      const rejectDecorationFloor = { ...policy, rejectDecorationFloor: true };
      expect(isStandable(air, air, decoration, policy)).toBe(true);
      expect(isStandable(air, air, decoration, rejectDecorationFloor)).toBe(
        false,
      );
      expect(
        isStandable(decoration, decoration, stone, rejectDecorationFloor),
      ).toBe(true);
    }),
  );
});

it("rejects a missing sample in any standing cell", () => {
  expect(isStandable(undefined, air, stone, policy)).toBe(false);
  expect(isStandable(air, undefined, stone, policy)).toBe(false);
  expect(isStandable(air, air, undefined, policy)).toBe(false);
});

const sample = fc.record({
  typeId: fc.oneof(fc.string(), fc.constantFrom(...CLEARABLE_DECORATIONS)),
  isAir: fc.boolean(),
  isLiquid: fc.boolean(),
  solidTop: fc.boolean(),
});

it("shares the same hazards between seat exits and warp landings", () => {
  expect(SEAT_STAND_POLICY.hazards).toBe(STAND_HAZARDS);
  expect(WARP_LANDING_POLICY.hazards).toBe(STAND_HAZARDS);
});

it("rejects a hazard at the feet, head or floor under both policies", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...STAND_HAZARDS),
      fc.oneof(fc.constant(air), sample),
      fc.oneof(fc.constant(air), sample),
      fc.oneof(fc.constant(stone), sample),
      (typeId, feet, head, floor) => {
        for (const policy of [SEAT_STAND_POLICY, WARP_LANDING_POLICY]) {
          expect(isStandable({ ...feet, typeId }, head, floor, policy)).toBe(
            false,
          );
          expect(isStandable(feet, { ...head, typeId }, floor, policy)).toBe(
            false,
          );
          expect(isStandable(feet, head, { ...floor, typeId }, policy)).toBe(
            false,
          );
        }
      },
    ),
  );
});

it("preserves seat exit decisions when no cell is hazardous", async () => {
  const safeIdSample = sample.filter(
    ({ typeId }) => !STAND_HAZARDS.has(typeId),
  );
  const previousPolicy: StandPolicy = {
    allowPassableBody: false,
    hazards: new Set(),
    rejectDecorationFloor: true,
    requireSolidFloor: false,
  };
  await fc.assert(
    fc.property(
      safeIdSample,
      safeIdSample,
      safeIdSample,
      (feet, head, floor) => {
        expect(isStandable(feet, head, floor, SEAT_STAND_POLICY)).toBe(
          isStandable(feet, head, floor, previousPolicy),
        );
      },
    ),
  );
});
