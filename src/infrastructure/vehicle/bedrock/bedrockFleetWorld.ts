// Implements the fleet ports with @minecraft/server (ADR 0012, 0066).
import type {
  BreakWorld,
  LimitWorld,
} from "../../../application/vehicle/ports/fleet";
import type { ItemReturn } from "../../../domain/shared/giveBack";
import type { PlayerId, VehicleId } from "../../../domain/shared/ids";
import type { FleetEntry } from "../../../domain/vehicle/fleet/fleet";
import { giveItemReturn, itemReturnAt } from "../../shared/gear/itemReturns";
import type { BedrockInventory } from "./bedrockInventory";
import { type EntityIndex, loadedVehicleEntities } from "./entityIndex";
import { fleetEntryOf, ITEM_TYPE, kindOfEntity } from "./identifiers";
import type { VehicleReleaser } from "./vehicleReleaser";

export class BedrockFleetWorld implements LimitWorld, BreakWorld {
  constructor(
    private readonly index: EntityIndex,
    private readonly releaser: VehicleReleaser,
    private readonly inventory: Pick<BedrockInventory, "giveItems">,
    private readonly gearItemType: (item: string) => string,
  ) {}

  loadedFleetEntries(): FleetEntry[] {
    return loadedVehicleEntities()
      .map(fleetEntryOf)
      .filter((entry) => entry !== undefined);
  }

  itemReturnOf(vehicleId: VehicleId): ItemReturn | undefined {
    const vehicle = this.index.entity(vehicleId);
    if (!vehicle) return undefined;
    const kind = kindOfEntity(vehicle.typeId);
    if (kind === undefined) return undefined;
    return itemReturnAt(vehicle, ITEM_TYPE[kind], "atGear", undefined);
  }

  returnItem = giveItemReturn;

  giveDecorItems(playerId: PlayerId, items: readonly string[]): void {
    this.inventory.giveItems(playerId, items.map(this.gearItemType));
  }

  removeVehicle(vehicleId: VehicleId): void {
    const vehicle = this.index.entity(vehicleId);
    this.releaser.release(vehicleId, vehicle);
    vehicle?.remove();
  }
}
