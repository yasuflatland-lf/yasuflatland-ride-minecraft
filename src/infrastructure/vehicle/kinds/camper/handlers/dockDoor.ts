import type { UseDockDoor } from "../../../../../application/vehicle/room/useDockDoor";
import { CAMPER_DOOR_COMPONENT } from "../identifiers";
import { type DockOwner, registerRoomComponent } from "./roomComponent";

export function registerDockDoor(
  door: UseDockDoor,
  dockDoorOwner: DockOwner,
): void {
  // A tap on any of the 3 door cells toggles the door; the drive owns its state,
  // ignores a second tap within the swing, and the next dock re-places the door
  // cells (ADR 0068, 0105).
  registerRoomComponent(
    CAMPER_DOOR_COMPONENT,
    dockDoorOwner,
    "anyone",
    ({ vehicleId }) => door.execute({ vehicleId }),
  );
}
