import { Swing } from "../../../shared/swing";
import { CAMPER_SPEC } from "./spec";

export const DOOR_STEPS = CAMPER_SPEC.doorSwingTicks;

/** A camper that was not parked starts with every door shut. */
export function restoreDoorSwing(
  saved: unknown,
  parked: boolean,
  target?: boolean,
): Swing {
  return Swing.restore(
    DOOR_STEPS,
    parked ? saved : undefined,
    parked ? target : undefined,
  );
}
