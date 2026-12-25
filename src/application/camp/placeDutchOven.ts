import { DUTCH_OVEN_SPEC } from "../../domain/camp/spec";
import type { BlockFace } from "../../domain/shared/blockFace";
import type { Cell } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { canUseBlockTop, placeOnGround } from "../shared/groundPlacement";
import type { DutchOvenWorld } from "./ports/dutchOven";

export class PlaceDutchOven {
  constructor(private readonly world: DutchOvenWorld) {}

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
    return placeOnGround(this.world, DUTCH_OVEN_SPEC, cmd, {
      isNear: this.world.hasDutchOvenNear.bind(this.world),
      spawn: this.world.spawnDutchOven.bind(this.world),
    });
  }
}
