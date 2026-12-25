import { GAS_LANTERN_SPEC } from "../../domain/camp/spec";
import type { BlockFace } from "../../domain/shared/blockFace";
import type { Cell } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { canUseBlockTop, placeOnGround } from "../shared/groundPlacement";
import type { GasLanternWorld } from "./ports/gasLantern";

export class PlaceGasLantern {
  constructor(private readonly world: GasLanternWorld) {}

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
    return placeOnGround(this.world, GAS_LANTERN_SPEC, cmd, {
      isNear: this.world.hasGasLanternNear.bind(this.world),
      spawn: this.world.spawnGasLantern.bind(this.world),
    });
  }
}
