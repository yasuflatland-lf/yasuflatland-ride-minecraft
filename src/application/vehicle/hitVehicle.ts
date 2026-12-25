// Use case: a player hit a vehicle (ADR 0008).
import type { ItemReturn } from "../../domain/shared/giveBack";
import type { PlayerId, VehicleId } from "../../domain/shared/ids";
import type { FleetRepository } from "../../domain/vehicle/fleet/fleetRepository";
import { SPEC } from "../../domain/vehicle/spec";
import type { VehicleRepository } from "../../domain/vehicle/vehicleRepository";
import { TakeBackByHits } from "../shared/takeBackByHits";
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

interface VehicleReturn {
  readonly item: ItemReturn | undefined;
  readonly cargo: readonly string[];
  readonly to: PlayerId;
}

export class HitVehicle {
  private readonly takeBack: TakeBackByHits<
    VehicleId,
    PlayerId,
    "occupied",
    VehicleReturn
  >;

  constructor(
    private readonly world: BreakWorld,
    private readonly repo: VehicleRepository,
    private readonly fleets: FleetRepository,
    private readonly clock: Clock,
  ) {
    this.takeBack = new TakeBackByHits({
      rule: SPEC.takeBack,
      refusal: (id) => this.repo.get(id)?.takeBackRefusal(),
      itemReturnOf: (id, player) => ({
        item: this.world.itemReturnOf(id),
        cargo: this.repo.get(id)?.cargo() ?? [],
        to: player,
      }),
      remove: (id) => {
        const fleet = this.fleets.load();
        retireVehicle(this.world, this.repo, fleet, id);
        this.fleets.save(fleet);
      },
      returnItem: ({ item, cargo, to }) => {
        if (item !== undefined) this.world.returnItem(item);
        if (cargo.length > 0) this.world.giveDecorItems(to, cargo);
      },
      feedback: {},
    });
  }

  execute(cmd: HitVehicleCommand): boolean {
    if (cmd.fromDeck || !this.repo.get(cmd.vehicleId)) return false;
    return (
      this.takeBack.hit(cmd.vehicleId, this.clock.now(), cmd.playerId) ===
      "taken"
    );
  }
}
