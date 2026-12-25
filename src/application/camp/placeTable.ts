import { TABLE_SPEC } from "../../domain/camp/spec";
import {
  tableCells,
  tableClearCells,
  tableOrigin,
  tableYaw,
} from "../../domain/camp/table";
import type { BlockFace } from "../../domain/shared/blockFace";
import { type Cell, cellOf } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { canUseBlockTop, placeOnCells } from "../shared/groundPlacement";
import type { TableWorld } from "./ports/table";

interface PlaceTableCommand {
  playerId?: PlayerId;
  dimensionId: DimensionId;
  blockLocation: Cell;
  yaw: number;
  slot: number;
}

export class PlaceTable {
  constructor(private readonly world: TableWorld) {}

  canUseBlock(dimensionId: DimensionId, block: Cell, face: BlockFace): boolean {
    return canUseBlockTop(this.world, dimensionId, block, face);
  }

  execute(cmd: PlaceTableCommand): boolean {
    const world = this.world;
    const { dimensionId: dimension, blockLocation: block } = cmd;
    const yaw = tableYaw(cmd.yaw);
    const at = tableOrigin(block, yaw);
    const ground = tableCells(block, yaw);
    return placeOnCells(
      { dimension, occupancy: world.occupancy, payment: world, cells: world },
      {
        support: [],
        notOwn: ground,
        occupies: ground.map((cell) => cellOf({ ...cell, y: cell.y + 1 })),
        clear: tableClearCells(block, yaw),
        refuses: TABLE_SPEC.refuses,
        spacing: () => !world.hasTableNear(dimension, at),
      },
      { player: cmd.playerId, slot: cmd.slot },
      () => world.spawnTable(dimension, at, yaw),
    ).placed;
  }
}
