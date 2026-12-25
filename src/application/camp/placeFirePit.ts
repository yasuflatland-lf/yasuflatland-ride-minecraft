import { FIRE_PIT_SPEC } from "../../domain/camp/spec";
import type { BlockFace } from "../../domain/shared/blockFace";
import type { Cell } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { canUseBlockTop, placeOnGround } from "../shared/groundPlacement";
import type { FirePitWorld } from "./ports/firePit";

export class PlaceFirePit {
  constructor(private readonly world: FirePitWorld) {}

  canUseBlock(dimension: DimensionId, block: Cell, face: BlockFace): boolean {
    return canUseBlockTop(this.world, dimension, block, face);
  }

  execute(cmd: {
    player: PlayerId;
    dimension: DimensionId;
    block: Cell;
    yaw: number;
    slot: number;
  }): boolean {
    return placeOnGround(this.world, FIRE_PIT_SPEC, cmd, {
      isNear: this.world.hasFirePitNear.bind(this.world),
      spawn: this.world.spawnFirePit.bind(this.world),
    });
  }
}
