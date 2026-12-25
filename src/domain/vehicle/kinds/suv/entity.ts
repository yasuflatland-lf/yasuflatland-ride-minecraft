import { soundId } from "../../../shared/soundId";
import type { EngineCommand } from "../../drive";
import type { EntityContract } from "../../entityContract";
import {
  TRANSFORMING_EVENTS,
  transformingProperties,
} from "../../motion/transformingEntity";
import type { SeatIndex } from "../../seats";
import { SUV_TRANSFORMING } from "./spec";

export const SUV_ENTITY = {
  properties: transformingProperties(SUV_TRANSFORMING.bank),
  events: TRANSFORMING_EVENTS,
  animations: ["door_fr", "door_fl", "door_rr", "door_rl"],
  restored: ["form"],
} as const satisfies EntityContract;

/** Door bone name for each seat (ADR 0009). */
const DOOR_BY_SEAT: readonly (typeof SUV_ENTITY.animations)[number][] =
  SUV_ENTITY.animations;

const DOOR_OPEN_SOUND = soundId("random.door_open");

export function doorCommands(seat: SeatIndex): EngineCommand[] {
  const name = DOOR_BY_SEAT[seat];
  return name === undefined
    ? []
    : [
        { type: "playAnimation", name },
        { type: "playSound", name: DOOR_OPEN_SOUND },
      ];
}
