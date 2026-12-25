import {
  type ParasolPose,
  parasolFootCells,
  parasolPose,
  parasolSupportCell,
  tooCloseToOtherBase,
} from "../../domain/resort/parasolPose";
import { PARASOL_SPEC } from "../../domain/resort/spec";
import type { BlockFace } from "../../domain/shared/blockFace";
import type { Cell } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { placeOnBlockTop } from "../shared/groundPlacement";
import type { ParasolWorld } from "./ports/parasolWorld";

export class PlaceParasol {
  constructor(private readonly world: ParasolWorld) {}
  execute(cmd: {
    player: PlayerId;
    dimension: DimensionId;
    block: Cell;
    face: BlockFace;
    yaw: number;
    slot: number;
  }): boolean {
    const world = this.world;
    const { player, dimension, block, face, yaw, slot } = cmd;
    const blocked = () => {
      world.showBlocked(player);
      return false;
    };
    let pose: ParasolPose;
    const result = placeOnBlockTop(
      {
        dimension,
        occupancy: world.occupancy,
        cells: world,
        payment: world,
        isOwnBlock: world.isOwnBlock.bind(world),
      },
      { block, face },
      () => {
        pose = parasolPose(block, yaw);
        const occupies = parasolFootCells(pose);
        return {
          occupies,
          support: [parasolSupportCell(pose)],
          clear: occupies,
          refuses: PARASOL_SPEC.refuses,
          spacing: () =>
            !tooCloseToOtherBase(
              pose.base,
              world.baseCellsNear(
                dimension,
                pose.base,
                PARASOL_SPEC.minBaseDistance,
              ),
            ),
        };
      },
      { player, slot },
      () => world.spawn(dimension, pose),
      (id) => world.layCeiling(id),
    );
    return result.placed || blocked();
  }
}
