import {
  type BeachChairPose,
  beachChairCells,
  beachChairClearCells,
  beachChairOrigin,
  beachChairPose,
  beachChairSupportCells,
} from "../../domain/resort/beachChair";
import {
  overlapsAny,
  RESORT_GEAR_QUERY_RADIUS,
} from "../../domain/resort/furniture";
import { BEACH_CHAIR_SPEC } from "../../domain/resort/spec";
import type { BlockFace } from "../../domain/shared/blockFace";
import type { Cell } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { placeOnBlockTop } from "../shared/groundPlacement";
import type { BeachChairWorld } from "./ports/beachChairWorld";

export class PlaceBeachChair {
  constructor(private readonly world: BeachChairWorld) {}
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
    let pose: BeachChairPose;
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
        pose = beachChairPose(block, yaw);
        const occupies = beachChairCells(pose);
        return {
          occupies,
          support: beachChairSupportCells(pose),
          clear: beachChairClearCells(pose),
          refuses: BEACH_CHAIR_SPEC.refuses,
          spacing: () => {
            const occupied = world.resortGearCells(
              dimension,
              beachChairOrigin(pose),
              RESORT_GEAR_QUERY_RADIUS,
            );
            return !overlapsAny(occupies, occupied);
          },
        };
      },
      { player, slot },
      () => world.spawn(dimension, pose),
    );
    return result.placed || blocked();
  }
}
