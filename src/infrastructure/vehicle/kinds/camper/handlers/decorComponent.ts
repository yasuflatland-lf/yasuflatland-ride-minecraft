import type { RemoveDecor } from "../../../../../application/vehicle/room/removeDecor";
import { asPlayerId } from "../../../../../domain/shared/ids";
import { componentPressPoint } from "../faceHeight";
import { CAMPER_DECOR_COMPONENT } from "../identifiers";
import { type DockOwner, registerRoomComponent } from "./roomComponent";

export function registerDecorComponent(
  remove: RemoveDecor,
  dockCellOwner: DockOwner,
): void {
  registerRoomComponent(
    CAMPER_DECOR_COMPONENT,
    dockCellOwner,
    "emptyHand",
    ({ player, vehicleId, cell, event }) => {
      remove.execute({
        playerId: asPlayerId(player.id),
        vehicleId,
        cell,
        point: componentPressPoint(event, player.inputInfo.lastInputModeUsed),
      });
    },
  );
}
