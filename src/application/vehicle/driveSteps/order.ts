import type { DriveStep } from "./context";
import { dealHits } from "./dealHits";
import { holdDock } from "./holdDock";
import { keepStandIn } from "./keepStandIn";
import { layCells } from "./layCells";
import { moveVehicle } from "./moveVehicle";
import { reshapeTerrain } from "./reshapeTerrain";
import { seatRiders } from "./seatRiders";
import { sendFinalCommands } from "./sendFinalCommands";
import { tallyRiderEffects } from "./tallyRiderEffects";
import { tellDriver } from "./tellDriver";

export const DRIVE_STEPS: readonly DriveStep[] = [
  tellDriver,
  holdDock,
  reshapeTerrain,
  tallyRiderEffects,
  moveVehicle,
  seatRiders,
  keepStandIn,
  layCells,
  dealHits,
  sendFinalCommands,
];
