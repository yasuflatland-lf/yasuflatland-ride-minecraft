import {
  type DutchOvenId,
  initialSimmering,
} from "../../domain/camp/dutchOven";
import type { FirePitId } from "../../domain/camp/firePit";
import {
  DUTCH_OVEN_SPEC,
  FIRE_PIT_SPOTS,
  FIRE_PIT_TOP_PX,
} from "../../domain/camp/spec";
import { cellOf } from "../../domain/shared/cells";
import { encodeHost, type Host } from "../../domain/shared/hosted";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { hostSpotPoint } from "../../domain/shared/tableTop";
import type { Vec3 } from "../../domain/shared/vec";
import { hasClearance } from "../shared/groundPlacement";
import { placePaid } from "../shared/paidPlacement";
import type { DutchOvenWorld } from "./ports/dutchOven";

export class PlaceDutchOvenOnFirePit {
  constructor(private readonly world: DutchOvenWorld) {}

  execute(cmd: { player: PlayerId; pit: FirePitId; slot: number }): boolean {
    const pit = this.world.firePit(cmd.pit);
    if (!pit || this.world.isCovered(cmd.pit)) return false;
    const cell = cellOf(pit.at);
    if (
      !hasClearance(this.world, pit.dimension, cell, DUTCH_OVEN_SPEC.clearance)
    )
      return false;
    const [spot] = FIRE_PIT_SPOTS;
    const result = placePaid(
      this.world,
      { player: cmd.player, slot: cmd.slot },
      () =>
        this.spawnHosted(pit, hostSpotPoint(pit, spot, FIRE_PIT_TOP_PX), {
          kind: "spot",
          hostType: "fire_pit",
          id: cmd.pit,
          spot: 0,
        }),
    );
    if (result.placed) this.world.setCovered(cmd.pit, true);
    return result.placed;
  }

  private spawnHosted(
    hostEntity: { dimension: DimensionId; yaw: number },
    at: Vec3,
    host: Host,
  ): DutchOvenId | undefined {
    const marker = encodeHost(host);
    const simmering = initialSimmering(host);
    return this.world.spawnDutchOven(
      hostEntity.dimension,
      at,
      hostEntity.yaw,
      (oven) => this.world.setHost(oven, marker, simmering),
    );
  }
}
