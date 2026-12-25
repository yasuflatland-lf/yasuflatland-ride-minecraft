import { expect, it } from "vitest";
import { VEHICLE_KINDS } from "../../src/domain/vehicle/kind";
import { BULLDOZER_MOTION } from "../../src/domain/vehicle/kinds/bulldozer/profile";
import { CAMPER_MOTION } from "../../src/domain/vehicle/kinds/camper/profile";
import { SCOOTER_MOTION } from "../../src/domain/vehicle/kinds/scooter/profile";
import { SPORTSBOAT_MOTION } from "../../src/domain/vehicle/kinds/sportsboat/profile";
import { SUV_MOTION } from "../../src/domain/vehicle/kinds/suv/profile";
import { KIND_LIMITS } from "./kindLimits";

it("uses each drive's motion limits and checks creep speed by kind", () => {
  // profileOf omits MotionLimits, so compare with the exports used by each drive.
  const motionByKind = {
    suv: SUV_MOTION,
    scooter: SCOOTER_MOTION,
    camper: CAMPER_MOTION,
    bulldozer: BULLDOZER_MOTION,
    sportsboat: SPORTSBOAT_MOTION,
  };
  for (const kind of VEHICLE_KINDS) {
    const { motion, creepSpeed } = KIND_LIMITS[kind];
    expect(motion, kind).toBe(motionByKind[kind]);
    expect(Number.isFinite(creepSpeed), kind).toBe(true);
    // The bulldozer has no creep mode (ADR 0136).
    if (kind === "bulldozer") {
      expect(creepSpeed, kind).toBe(0);
    } else {
      expect(creepSpeed, kind).toBeGreaterThan(0);
    }
  }
});
