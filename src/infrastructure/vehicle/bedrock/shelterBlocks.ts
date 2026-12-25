import type { Entity } from "@minecraft/server";
import type { SpaceCheck } from "../../../application/shared/ports/space";
import { type Cell, cellKey } from "../../../domain/shared/cells";
import {
  asDimensionId,
  type DimensionId,
  type VehicleId,
} from "../../../domain/shared/ids";
import { id, OPEN_RAIN_BLOCK } from "../../shared/identifiers";
import { SingleBlockLayer } from "../../shared/laid/laidBlockLayer";
import type { PerVehicleState } from "./ownedEntities";

const RECHECK_TICKS = 20;

interface ShelterState {
  dimension: DimensionId | undefined;
  keys: ReadonlySet<string>;
  remaining: number;
}

export class ShelterBlocks implements PerVehicleState {
  private readonly layer = new SingleBlockLayer<VehicleId>(
    OPEN_RAIN_BLOCK,
    id("shelter_cells"),
    // The first cell above the roof is inside the host's own vehicle space.
    () => false,
    "vehicle shelter",
  );
  private readonly states = new Map<VehicleId, ShelterState>();

  constructor(private readonly campSpace: SpaceCheck) {}

  keep(
    vehicleId: VehicleId,
    vehicle: Entity | undefined,
    cells: readonly Cell[],
  ): void {
    const dimension = vehicle && asDimensionId(vehicle.dimension.id);
    const wanted =
      dimension && cells.length > 0
        ? cells.filter((cell) => !this.campSpace(dimension, cell))
        : [];
    const prior = this.states.get(vehicleId);
    if (
      prior &&
      prior.dimension === dimension &&
      prior.keys.size === wanted.length &&
      wanted.every((cell) => prior.keys.has(cellKey(cell)))
    ) {
      if (prior.remaining === 0) return;
      prior.remaining--;
      if (prior.remaining > 0) return;
    }
    // Even an empty first tick must restore and clear a saved ceiling.
    let remaining = RECHECK_TICKS;
    if (vehicle && wanted.length > 0)
      this.layer.lay(vehicleId, vehicle, wanted);
    else if (this.layer.clear(vehicleId, vehicle).length === 0) remaining = 0;
    if (!vehicle && remaining === 0) {
      this.states.delete(vehicleId);
      return;
    }
    this.states.set(vehicleId, {
      dimension,
      keys: new Set(wanted.map(cellKey)),
      remaining,
    });
  }

  release(vehicleId: VehicleId, vehicle: Entity | undefined): void {
    // The drive loop sweeps missing vehicles before releasing their aggregates.
    if (!vehicle && !this.states.get(vehicleId)?.dimension) return;
    this.keep(vehicleId, vehicle, []);
    if (this.states.get(vehicleId)?.remaining === 0)
      this.states.delete(vehicleId);
  }

  sweepGone(live: ReadonlySet<VehicleId>): void {
    for (const vehicleId of this.states.keys())
      if (!live.has(vehicleId)) this.keep(vehicleId, undefined, []);
  }

  ownerOf(
    dimensionId: DimensionId,
    cell: Cell,
    typeId: string,
  ): VehicleId | undefined {
    return this.layer.ownerOf(dimensionId, cell, typeId);
  }
}
