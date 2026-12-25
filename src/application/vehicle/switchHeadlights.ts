import type { PlayerId, VehicleId } from "../../domain/shared/ids";
import { HEADLIGHT_MESSAGES } from "../../domain/vehicle/lighting/headlights";
// Use case: a player uses the headlight switch while riding a vehicle (ADR 0020).
import type { VehicleRepository } from "../../domain/vehicle/vehicleRepository";
import type { HeadlightWorld } from "./ports/headlights";
import type { Clock } from "./ports/shared";
import type { SwitchFeedback } from "./switchFeedback";

interface SwitchHeadlightsCommand {
  playerId: PlayerId;
  vehicleId: VehicleId;
}

export class SwitchHeadlights {
  constructor(
    private readonly world: HeadlightWorld,
    private readonly repo: VehicleRepository,
    private readonly clock: Clock,
    private readonly feedback?: SwitchFeedback,
  ) {}

  execute(cmd: SwitchHeadlightsCommand): boolean {
    const vehicle = this.repo.get(cmd.vehicleId);
    const next = vehicle?.switchHeadlights(cmd.playerId, this.clock.now());
    if (next === undefined) return false;
    if (!this.world.setHeadlights(cmd.vehicleId, next === "on")) return false;
    this.feedback?.show(cmd.playerId, HEADLIGHT_MESSAGES, next);
    return true;
  }
}
