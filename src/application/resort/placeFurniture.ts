import {
  FURNITURE_SPEC,
  type FurnitureKind,
  type FurniturePose,
  furnitureCells,
  furnitureClearCells,
  furniturePose,
  furnitureSupportCells,
  overlapsAny,
  RESORT_GEAR_QUERY_RADIUS,
} from "../../domain/resort/furniture";
import type { BlockFace } from "../../domain/shared/blockFace";
import type { Cell } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { placeOnBlockTop } from "../shared/groundPlacement";
import type { FurnitureWorld } from "./ports/furnitureWorld";

export class PlaceFurniture {
  constructor(private readonly world: FurnitureWorld) {}
  execute(cmd: {
    player: PlayerId;
    dimension: DimensionId;
    block: Cell;
    face: BlockFace;
    yaw: number;
    slot: number;
    kind: FurnitureKind;
  }): boolean {
    const world = this.world;
    const { player, dimension, block, face, yaw, slot, kind } = cmd;
    const blocked = () => {
      world.showBlocked(player);
      return false;
    };
    let pose: FurniturePose;
    const result = placeOnBlockTop(
      {
        dimension,
        occupancy: world.occupancy,
        cells: world,
        payment: world.paymentFor(kind),
        isOwnBlock: world.isOwnBlock.bind(world),
      },
      { block, face },
      () => {
        pose = furniturePose(block, yaw, kind);
        const occupies = furnitureCells(pose);
        return {
          occupies,
          support: furnitureSupportCells(pose),
          clear: furnitureClearCells(pose),
          refuses: FURNITURE_SPEC[kind].refuses,
          spacing: () => {
            const occupied = world.resortGearCells(
              dimension,
              pose.origin,
              RESORT_GEAR_QUERY_RADIUS,
            );
            return !overlapsAny(occupies, occupied);
          },
        };
      },
      { player, slot },
      () => world.spawn(dimension, pose),
      FURNITURE_SPEC[kind].top ? (id) => world.layTop(id) : undefined,
    );
    return result.placed || blocked();
  }
}
