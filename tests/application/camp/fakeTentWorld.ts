import type { TentWorld } from "../../../src/application/camp/ports/tent";
import {
  asTentId,
  type PitchRefusal,
  type PitchSurvey,
  type TentId,
  type TentPose,
  tentClearCells,
  tentGroundCells,
} from "../../../src/domain/camp/tent";
import type { Cell } from "../../../src/domain/shared/cells";
import type { ItemReturn } from "../../../src/domain/shared/giveBack";
import {
  asDimensionId,
  type DimensionId,
  type PlayerId,
} from "../../../src/domain/shared/ids";
import type { Vec3 } from "../../../src/domain/shared/vec";

/** Flat stone ground with air above it, nobody around, and no tents. */
export function fineSurvey(pose: TentPose): PitchSurvey {
  return {
    clear: tentClearCells(pose).map(() => "minecraft:air"),
    ground: tentGroundCells(pose).map(() => ({
      typeId: "minecraft:stone",
      liquid: false,
    })),
    vehicleSpace: false,
    campSpace: false,
    occupants: 0,
    tents: 0,
  };
}

/** An in-memory TentWorld that records every call in `calls`, in order. */
export class FakeTentWorld implements TentWorld {
  ownBlocks = new Set<string>();
  /** Block types by "x,y,z"; unlisted cells read as stone. */
  types = new Map<string, string>();
  surveyOf: (pose: TentPose) => PitchSurvey = fineSurvey;
  creative = false;
  consumeResult = true;
  pitchResult: TentId | undefined = asTentId("tent");
  occupied = false;
  readonly calls: [string, ...unknown[]][] = [];

  isOwnBlock(_d: DimensionId, at: Vec3): boolean {
    return this.ownBlocks.has(`${at.x},${at.y},${at.z}`);
  }
  typeIdAt(_d: DimensionId, at: Vec3): string | undefined {
    return this.types.get(`${at.x},${at.y},${at.z}`) ?? "minecraft:stone";
  }
  survey(_d: DimensionId, pose: TentPose): PitchSurvey {
    return this.surveyOf(pose);
  }
  isCreative(): boolean {
    return this.creative;
  }
  consumeItem(playerId: PlayerId, slot: number): boolean {
    this.calls.push(["consumeItem", playerId, slot]);
    return this.consumeResult;
  }
  refund(playerId: PlayerId, slot: number): void {
    this.calls.push(["refund", playerId, slot]);
  }
  clearDecorations(_d: DimensionId, cells: readonly Cell[]): void {
    this.calls.push(["clearDecorations", cells]);
  }
  pitch(_d: DimensionId, pose: TentPose): TentId | undefined {
    this.calls.push(["pitch", pose]);
    return this.pitchResult;
  }
  showPitchRefusal(playerId: PlayerId, reason: PitchRefusal): void {
    this.calls.push(["showPitchRefusal", playerId, reason]);
  }
  isOccupied(): boolean {
    return this.occupied;
  }
  itemReturnOf(item: TentId, receiver: PlayerId | undefined): ItemReturn {
    this.calls.push(["itemReturnOf", item, receiver]);
    return {
      item,
      receiver,
      at: { x: 0, y: 0, z: 0 },
      dimension: asDimensionId("overworld"),
    };
  }
  returnItem({ item, receiver }: ItemReturn): void {
    this.calls.push(["returnItem", item, receiver]);
  }
  entityLoaded(tentId: TentId): boolean {
    this.calls.push(["entityLoaded", tentId]);
    return true;
  }
  unlayBlocks(tentId: TentId): void {
    this.calls.push(["unlayBlocks", tentId]);
  }
  clearBlocksByPose(tentId: TentId): void {
    this.calls.push(["clearBlocksByPose", tentId]);
  }
  clearTentBlocks(dimensionId: DimensionId, cells: readonly Cell[]): void {
    this.calls.push(["clearTentBlocks", dimensionId, cells]);
  }
  removeTent(tentId: TentId): void {
    this.calls.push(["removeTent", tentId]);
  }
  showHitsLeft(playerId: PlayerId, hitsLeft: number): void {
    this.calls.push(["showHitsLeft", playerId, hitsLeft]);
  }
  showOccupied(playerId: PlayerId): void {
    this.calls.push(["showOccupied", playerId]);
  }

  names(): string[] {
    return this.calls.map(([name]) => name);
  }
}
