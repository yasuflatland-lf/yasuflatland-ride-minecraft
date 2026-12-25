// The SUV's drive: the shared transforming drivetrain with the SUV's values, plus its doors (ADR 0050).
import type { EngineCommand, RestoredValues } from "../../drive";
import { TransformingDrive } from "../../motion/transformingDrive";
import type { SeatIndex } from "../../seats";
import { doorCommands } from "./entity";
import { SUV_MOTION, SUV_TYRES } from "./profile";
import { SUV_TRANSFORMING } from "./spec";

export class SuvDrive extends TransformingDrive {
  constructor(yaw: number, restored: RestoredValues) {
    super(yaw, restored, SUV_TRANSFORMING, SUV_MOTION, SUV_TYRES);
  }

  override onSeatVacated(seat: SeatIndex): readonly EngineCommand[] {
    return doorCommands(seat);
  }
}
