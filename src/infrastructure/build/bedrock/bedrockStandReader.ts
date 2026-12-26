import type { FacingReader } from "../../../application/build/ports/facing";
import type { StandReader } from "../../../application/build/ports/stand";
import type { PasteSpot } from "../../../domain/build/clipboard/spot";
import { BUILD_SPEC } from "../../../domain/build/spec";
import { cellOf } from "../../../domain/shared/cells";
import { asDimensionId, type PlayerId } from "../../../domain/shared/ids";
import { playerById } from "../../shared/engine/players";

export class BedrockStandReader implements StandReader {
  constructor(private readonly facing: FacingReader) {}

  standOf(playerId: PlayerId): PasteSpot | undefined {
    try {
      const player = playerById(playerId);
      if (!player?.isValid) return undefined;
      const { x, y, z } = player.location;
      return Object.freeze({
        cell: cellOf({ x, y: y + BUILD_SPEC.standFootLift, z }),
        dimensionId: asDimensionId(player.dimension.id),
        facing: this.facing.facingOf(playerId),
      });
    } catch {
      return undefined;
    }
  }
}
