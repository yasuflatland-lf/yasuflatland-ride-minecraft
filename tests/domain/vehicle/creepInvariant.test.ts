import { describe, expect, it } from "vitest";
import { VEHICLE_KINDS } from "../../../src/domain/vehicle/kind";
import { SPEC } from "../../../src/domain/vehicle/spec";
import { KIND_LIMITS } from "../../support/kindLimits";

// updateSpeed's creep branch has no final clamp, so a creepSpeed above maxSpeed
// would push the internal speed out of range.
describe("creepSpeed invariant for every vehicle kind", () => {
  it.each(VEHICLE_KINDS)(
    "%s creeps within its speed range and below the ram threshold",
    (kind) => {
      const { motion, creepSpeed } = KIND_LIMITS[kind];
      const { maxSpeed } = motion;
      expect(creepSpeed).toBeGreaterThanOrEqual(0);
      expect(creepSpeed).toBeLessThanOrEqual(maxSpeed);
      expect(creepSpeed).toBeLessThan(SPEC.ramMinSpeed);
    },
  );
});
