import type { PressStorage } from "../../../../../application/vehicle/room/pressStorage";
import { asPlayerId } from "../../../../../domain/shared/ids";
import { componentPressPoint } from "../faceHeight";
import { CAMPER_CABINET_COMPONENT } from "../identifiers";
import { type DockOwner, registerRoomComponent } from "./roomComponent";

export function registerStorage(
  press: PressStorage,
  dockCellOwner: DockOwner,
): void {
  // Every storage unit's compartments and open doors' plates share one component. Held gear never gets
  // here: the decor handler cancels its press and places the gear (ADR 0093). Any other held
  // item is ignored, like on the shower-toilet (ADR 0098, 0114, 0121).
  registerRoomComponent(
    CAMPER_CABINET_COMPONENT,
    dockCellOwner,
    "emptyHand",
    ({ player, vehicleId, cell, event }) => {
      press.execute({
        playerId: asPlayerId(player.id),
        vehicleId,
        cell,
        point: componentPressPoint(event, player.inputInfo.lastInputModeUsed),
      });
    },
  );
}
