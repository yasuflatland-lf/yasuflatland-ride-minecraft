import type { PlayerId } from "../../../domain/shared/ids";
import type { ChaseCamera } from "../../../domain/vehicle/profile";
import type { RiderProtection } from "../../../domain/vehicle/riderProtection";
import type { TickOutcome, Vehicle } from "../../../domain/vehicle/vehicle";
import type { OneShotOrders, OwedOrders } from "../owedOrders";
import type { DriveWorld, VehicleSnapshot } from "../ports/drive";

export interface RiderTally {
  readonly thirdPersonRiders: Map<PlayerId, ChaseCamera>;
  readonly underwater: Set<PlayerId>;
  readonly protections: Map<PlayerId, Set<RiderProtection>>;
}

export interface DriveStepContext {
  readonly world: DriveWorld;
  readonly owed: OwedOrders;
  readonly snap: VehicleSnapshot;
  readonly vehicle: Vehicle;
  readonly out: TickOutcome;
  readonly orders: OneShotOrders;
  readonly tally: RiderTally;
}

export type DriveStep = (ctx: DriveStepContext) => void;
