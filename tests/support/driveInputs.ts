import type { RawInput } from "../../src/domain/vehicle/driveInput";
import type { GroundInput } from "../../src/domain/vehicle/motion/motion";

export const IDLE: RawInput = Object.freeze({
  moveX: 0,
  moveY: 0,
  jump: false,
});
export const FORWARD: RawInput = Object.freeze({ ...IDLE, moveY: 1 });
export const GROUND_FULL_THROTTLE: GroundInput = Object.freeze({
  throttle: 1,
  steer: 0,
  handbrake: false,
  creep: false,
});
