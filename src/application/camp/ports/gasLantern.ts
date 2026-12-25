import type { GasLanternId } from "../../../domain/camp/gasLantern";
import type { DimensionId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import type { TopHostWorld } from "../../shared/placeOnTop";
import type { GearOccupancy } from "../../shared/ports/gearOccupancy";
import type { HitsLeftFeedback } from "../../shared/ports/hitsLeft";
import type { ItemReturns } from "../../shared/ports/itemReturns";

export interface GasLanternWorld
  extends HitsLeftFeedback,
    TopHostWorld,
    ItemReturns<GasLanternId> {
  readonly occupancy: GearOccupancy;
  hasGasLanternNear(dimension: DimensionId, at: Vec3): boolean;
  spawnGasLantern(
    dimension: DimensionId,
    at: Vec3,
    yaw: number,
  ): GasLanternId | undefined;
  isLit(id: GasLanternId): boolean | undefined;
  setLit(id: GasLanternId, on: boolean): void;
  relayLight(id: GasLanternId, lit: boolean): void;
  clearLight(id: GasLanternId): void;
  removeGasLantern(id: GasLanternId): void;
  loadedGasLanterns(): readonly GasLanternId[];
  /** The saved host marker, or "" for a lantern on the ground. */
  host(id: GasLanternId): string;
  /** See HostedKindPort.isHostAreaLoaded. */
  isHostAreaLoaded(id: GasLanternId): boolean;
  hostExists(hostId: string): boolean;
}
