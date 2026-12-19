// Use case: a player hit a vehicle (ADR 0008).
import type { PlayerId, VehicleId } from "../../domain/shared/ids";
import type { FleetRepository } from "../../domain/vehicle/fleet/fleetRepository";
import type { VehicleRepository } from "../../domain/vehicle/vehicleRepository";
import type { BreakWorld } from "./ports/fleet";
import type { Clock } from "./ports/shared";
import { retireVehicle } from "./retireVehicle";

interface HitVehicleCommand {
  /** The player who hit receives the cargo (ADR 0093). */
  playerId: PlayerId;
  vehicleId: VehicleId;
  /** The attacker stands on a deck floor block (ADR 0063). */
  fromDeck: boolean;
}

export class HitVehicle {
  constructor(
    private readonly world: BreakWorld,
    private readonly repo: VehicleRepository,
    private readonly fleets: FleetRepository,
    private readonly clock: Clock,
  ) {}

  execute(cmd: HitVehicleCommand): boolean {
    if (cmd.fromDeck) return false;
    const vehicle = this.repo.get(cmd.vehicleId);
    if (!vehicle) return false;
    if (!vehicle.receiveHit(cmd.playerId, this.clock.now())) return false;
    const cargo = vehicle.cargo();
    const itemReturn = this.world.itemReturnOf(cmd.vehicleId);
    const fleet = this.fleets.load();
    retireVehicle(this.world, this.repo, fleet, cmd.vehicleId);
    this.fleets.save(fleet);
    if (itemReturn !== undefined) this.world.returnItem(itemReturn);
    if (cargo.length > 0) this.world.giveDecorItems(cmd.playerId, cargo);
    return true;
  }
}
