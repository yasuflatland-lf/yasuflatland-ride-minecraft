import {
  type BlockComponentPlayerInteractEvent,
  type Player,
  system,
} from "@minecraft/server";
import { type Cell, cellOf } from "../../../../../domain/shared/cells";
import {
  asDimensionId,
  type VehicleId,
} from "../../../../../domain/shared/ids";
import { heldTypeId } from "../../../../shared/engine/heldItem";
import type { DockLayer } from "../../../bedrock/dockLayer";

export type DockOwner = DockLayer["cellOwner"];

interface RoomPress<P extends Player | undefined> {
  readonly vehicleId: VehicleId;
  readonly cell: Cell;
  readonly player: P;
  readonly event: BlockComponentPlayerInteractEvent;
}

export function registerRoomComponent(
  component: string,
  owner: DockOwner,
  gate: "emptyHand",
  handle: (press: RoomPress<Player>) => void,
): void;
export function registerRoomComponent(
  component: string,
  owner: DockOwner,
  gate: "anyone",
  handle: (press: RoomPress<Player | undefined>) => void,
): void;
export function registerRoomComponent<P extends Player | undefined>(
  component: string,
  owner: DockOwner,
  gate: "emptyHand" | "anyone",
  handle: (press: RoomPress<P>) => void,
): void {
  system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
    blockComponentRegistry.registerCustomComponent(component, {
      onPlayerInteract: (event) => {
        const { player } = event;
        if (
          gate === "emptyHand" &&
          (!player || heldTypeId(player) !== undefined)
        )
          return;
        const cell = cellOf(event.block.location);
        const vehicleId = owner(asDimensionId(event.dimension.id), cell);
        if (vehicleId === undefined) return;
        // The overloads require a player only for the gate that checked for one.
        handle({ vehicleId, cell, player: player as P, event });
      },
    });
  });
}
