import type { PressShowerToilet } from "../../../../../application/vehicle/room/pressShowerToilet";
import { CAMPER_SHOWER_TOILET_COMPONENT } from "../identifiers";
import { type DockOwner, registerRoomComponent } from "./roomComponent";

export function registerShowerToilet(
  showerToilet: PressShowerToilet,
  dockCellOwner: DockOwner,
): void {
  // The doorway plate and the wall behind the open door both carry this component; the
  // camper decides from its door and the player's feet whether the door swings or the
  // shower runs. Held items never get here: gear is cancelled by the decor handler, and
  // anything else is ignored (ADR 0094, 0098, 0118).
  registerRoomComponent(
    CAMPER_SHOWER_TOILET_COMPONENT,
    dockCellOwner,
    "emptyHand",
    ({ vehicleId, player }) =>
      showerToilet.execute({ vehicleId, feet: player.location }),
  );
}
