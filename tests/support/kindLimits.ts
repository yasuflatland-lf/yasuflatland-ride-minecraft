import type { VehicleKind } from "../../src/domain/vehicle/kind";
import { BULLDOZER_MOTION } from "../../src/domain/vehicle/kinds/bulldozer/profile";
import {
  CAMPER_MOTION,
  CAMPER_TYRES,
} from "../../src/domain/vehicle/kinds/camper/profile";
import {
  SCOOTER_MOTION,
  SCOOTER_TYRES,
} from "../../src/domain/vehicle/kinds/scooter/profile";
import { SPORTSBOAT_MOTION } from "../../src/domain/vehicle/kinds/sportsboat/profile";
import { SPORTSBOAT_SPEC } from "../../src/domain/vehicle/kinds/sportsboat/spec";
import {
  SUV_MOTION,
  SUV_TYRES,
} from "../../src/domain/vehicle/kinds/suv/profile";
import {
  type MotionLimits,
  NO_HANDBRAKE_NO_CREEP,
} from "../../src/domain/vehicle/motion/limits";

// Typed by VehicleKind, so adding a kind fails the build until its row is added here.
// The sports boat keeps its creep speed outside TyreLimits (drive.ts).
export const KIND_LIMITS: Record<
  VehicleKind,
  { motion: MotionLimits; creepSpeed: number }
> = {
  scooter: {
    motion: SCOOTER_MOTION,
    creepSpeed: SCOOTER_TYRES.creepSpeed,
  },
  suv: { motion: SUV_MOTION, creepSpeed: SUV_TYRES.creepSpeed },
  camper: {
    motion: CAMPER_MOTION,
    creepSpeed: CAMPER_TYRES.creepSpeed,
  },
  sportsboat: {
    motion: SPORTSBOAT_MOTION,
    creepSpeed: SPORTSBOAT_SPEC.creepSpeed,
  },
  bulldozer: {
    motion: BULLDOZER_MOTION,
    creepSpeed: NO_HANDBRAKE_NO_CREEP.creepSpeed,
  },
};
