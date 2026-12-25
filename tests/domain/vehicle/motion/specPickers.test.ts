import * as fc from "fast-check";
import { expect, it } from "vitest";
import { ticks } from "../../../../src/domain/shared/ticks";
import { SUV_TRANSFORMING } from "../../../../src/domain/vehicle/kinds/suv/spec";
import { BoostRule } from "../../../../src/domain/vehicle/motion/boost";
import { FORMS } from "../../../../src/domain/vehicle/motion/forms";
import {
  motionLimitsOf,
  tyreLimitsOf,
} from "../../../../src/domain/vehicle/motion/limits";
import {
  mediumFor,
  transformingSpecOf,
} from "../../../../src/domain/vehicle/motion/transforming";
import {
  submergePolicy,
  surfacePolicy,
} from "../../../../src/domain/vehicle/motion/water";
import { testSubmergePolicy } from "../../../support/transforming";

const tuning = fc.double({ noNaN: true, noDefaultInfinity: true });
const duration = fc.nat().map(ticks);

it("selects only the ground motion and tyre fields from a kind spec", async () => {
  const motion = fc.record({
    maxSpeed: tuning,
    maxReverse: tuning,
    accel: tuning,
    reverseAccel: tuning,
    brake: tuning,
    drag: tuning,
    turnRate: tuning,
    steerFullSpeed: tuning,
    grip: tuning,
  });
  const tyres = fc.record({ handbrakeGrip: tuning, creepSpeed: tuning });

  await fc.assert(
    fc.property(motion, tyres, tuning, (motion, tyres, extra) => {
      const spec = { ...motion, ...tyres, extra };
      const motionLimits = motionLimitsOf(spec);
      const tyreLimits = tyreLimitsOf(spec);
      expect(motionLimits).toStrictEqual({ ...motion });
      expect(tyreLimits).toStrictEqual({ ...tyres });
      expect(Object.isFrozen(motionLimits)).toBe(true);
      expect(Object.isFrozen(tyreLimits)).toBe(true);
    }),
  );
});

it("copies only core tuning, builds air and preserves the supplied parts", async () => {
  const transforming = fc.record({
    carHeight: tuning,
    doubleTapTicks: duration,
    takeoffTicks: duration,
    takeoffClimb: tuning,
    landingSink: tuning,
    maxClimb: tuning,
    flightVerticalDrag: tuning,
    waterVerticalDrag: tuning,
    floatDraft: tuning,
    floatGain: tuning,
    surfaceRise: tuning,
    gearDownHeight: tuning,
    gearProbeOffset: tuning,
    hitboxFront: tuning,
    stepLaneOffset: tuning,
  });
  const bank = fc.record({
    maxBank: fc.integer({ min: 1, max: 90 }),
    bankRate: tuning,
    bankSink: tuning,
    bankEasing: fc.constantFrom("smooth" as const, "constant" as const),
  });
  const diving = fc
    .record({
      water: fc.record({ drag: tuning, maxSpeed: tuning }),
      stepProbeDrop: tuning,
    })
    .map(submergePolicy);
  const parts = fc.record({
    boost: fc.integer({ min: 1, max: 10 }).map((scale) => new BoostRule(scale)),
    bank: fc.option(bank, { nil: undefined }),
    waterPolicy: fc.oneof(diving, fc.constant(surfacePolicy(ticks(45)))),
  });

  await fc.assert(
    fc.property(
      transforming,
      tuning,
      tuning,
      parts,
      (values, maxSpeed, flightDrag, parts) => {
        const spec = { ...values, maxSpeed, flightDrag, extra: true };
        const result = transformingSpecOf(spec, parts);
        expect(result).toStrictEqual({
          ...values,
          air: { drag: flightDrag, maxSpeed },
          boost: parts.boost,
          ...(parts.bank && { bank: parts.bank }),
          waterPolicy: parts.waterPolicy,
        });
        expect(result.boost).toBe(parts.boost);
        expect(result.bank).toBe(parts.bank);
        expect(result.waterPolicy).toBe(parts.waterPolicy);
        expect(Object.isFrozen(result)).toBe(true);
        expect(Object.isFrozen(result.air)).toBe(true);
        if (result.waterPolicy.kind === "submerge")
          expect(Object.isFrozen(result.waterPolicy.water)).toBe(true);
      },
    ),
  );
});

it("uses water only for a submarine with a diving policy", () => {
  const diving = testSubmergePolicy();
  const surface = surfacePolicy(ticks(45));
  for (const form of FORMS) {
    const { air } = SUV_TRANSFORMING;
    expect(mediumFor({ ...SUV_TRANSFORMING, waterPolicy: diving }, form)).toBe(
      form === "submarine" ? diving.water : air,
    );
    expect(mediumFor({ ...SUV_TRANSFORMING, waterPolicy: surface }, form)).toBe(
      air,
    );
  }
});
