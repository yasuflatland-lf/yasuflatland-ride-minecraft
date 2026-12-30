import { vi } from "vitest";
import type { AimReader } from "../../../src/application/build/ports/aim";
import type { BuildBlockWorld } from "../../../src/application/build/ports/blocks";
import type {
  BuildFeedback,
  BuildMessage,
  BuildMessageId,
  BuildMode,
  BuildNotice,
} from "../../../src/application/build/ports/feedback";
import type { GroundProbe } from "../../../src/application/build/ports/ground";
import type { PlacerMemory } from "../../../src/application/build/ports/placerMemory";
import type { BuildPlayers } from "../../../src/application/build/ports/players";
import type { BuildStructureStore } from "../../../src/application/build/ports/structures";
import type {
  TapTargetPlacement,
  TapTargets,
} from "../../../src/application/build/ports/tapTargets";
import { SyncTapTarget } from "../../../src/application/build/syncTapTarget";
import type { Logger } from "../../../src/application/shared/ports/logger";
import { AIR, type BlockState } from "../../../src/domain/build/blockState";
import {
  mayEditCell,
  mayRestoreCell,
} from "../../../src/domain/build/edit/cellProtection";
import type { HeightRange } from "../../../src/domain/build/heightRange";
import { DEFAULT_PLACEMENT } from "../../../src/domain/build/placer/memory";
import type { PreviewSet } from "../../../src/domain/build/preview/preview";
import type { ColumnTop } from "../../../src/domain/build/terrain/column";
import { type Cell, cellOf } from "../../../src/domain/shared/cells";
import type { DimensionId, PlayerId } from "../../../src/domain/shared/ids";
import { asDimensionId } from "../../../src/domain/shared/ids";
import { InMemorySessionRepository } from "../../../src/infrastructure/build/persistence/inMemorySessionRepository";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { FakeStructureStore } from "./fakes/structureStore";

export const overworld = asDimensionId("minecraft:overworld");
export const nether = asDimensionId("minecraft:nether");

export class FakeSessions extends InMemorySessionRepository {
  constructor(
    structures: Pick<BuildStructureStore, "discard"> = new FakeStructureStore(),
    log: Logger = { warn: () => {} },
  ) {
    super(structures, log);
  }
}

export class FakeFeedback implements BuildFeedback {
  notices: BuildNotice[] = [];
  showNotice(_player: PlayerId, notice: BuildNotice) {
    this.notices.push(notice);
  }
  undoHints: PlayerId[] = [];
  showUndoHint(playerId: PlayerId) {
    this.undoHints.push(playerId);
  }
  messages: {
    message: BuildMessageId;
    count?: number;
    material?: BlockState;
    skippedCount?: number;
  }[] = [];
  sizes: { playerId: PlayerId; size: { x: number; y: number; z: number } }[] =
    [];
  aimingSizes: boolean[] = [];
  showSize(
    playerId: PlayerId,
    size: { x: number; y: number; z: number },
    aiming = false,
  ) {
    this.sizes.push({ playerId, size });
    this.aimingSizes.push(aiming);
  }
  modes: { playerId: PlayerId; mode: BuildMode }[] = [];
  showMode(playerId: PlayerId, mode: BuildMode) {
    this.modes.push({ playerId, mode });
  }
  previews: {
    playerId: PlayerId;
    dimensionId: DimensionId | undefined;
    set: PreviewSet;
  }[] = [];
  showMessage(_player: PlayerId, message: BuildMessage) {
    this.messages.push(message);
  }
  drawPreview(
    playerId: PlayerId,
    dimensionId: DimensionId | undefined,
    set: PreviewSet,
  ) {
    this.previews.push({ playerId, dimensionId, set });
  }
}

export class FakeWorld implements BuildBlockWorld {
  private readonly blocks = new Map<string, BlockState>();
  readonly heightRanges = new Map<DimensionId, HeightRange>();
  readonly protectedCells = new Set<string>();
  readonly laidCells = new Set<string>();
  readonly refusedCells = new Set<string>();
  readonly unreadableCells = new Set<string>();
  writes = 0;
  heightRange(dimensionId: DimensionId): HeightRange {
    return this.heightRanges.get(dimensionId) ?? OVERWORLD_RANGE;
  }
  columnTop(dimensionId: DimensionId, x: number, z: number): ColumnTop {
    const { maxY } = this.heightRange(dimensionId);
    return this.stateAt(dimensionId, cellOf({ x, y: maxY, z })) === undefined
      ? { kind: "unreadable" }
      : { kind: "top", y: maxY };
  }
  stateAt(_d: DimensionId, cell: Cell) {
    if (this.unreadableCells.has(cellKey(cell))) return undefined;
    return this.blocks.get(cellKey(cell)) ?? AIR;
  }
  isAir(dimensionId: DimensionId, cell: Cell) {
    return this.stateAt(dimensionId, cell)?.typeId === AIR.typeId;
  }
  setState(_d: DimensionId, cell: Cell, state: BlockState) {
    return this.write(cell, state);
  }
  erase(_d: DimensionId, cell: Cell) {
    return this.write(cell, AIR);
  }
  private write(cell: Cell, state: BlockState) {
    if (this.refusedCells.has(cellKey(cell))) return false;
    this.writes++;
    this.blocks.set(cellKey(cell), state);
    return true;
  }
  mayEdit(_d: DimensionId, cell: Cell) {
    const key = cellKey(cell);
    return mayEditCell({
      claimed: this.protectedCells.has(key),
      block: { laid: this.laidCells.has(key) },
    });
  }
  mayRestore(_d: DimensionId, cell: Cell) {
    return mayRestoreCell({ claimed: this.protectedCells.has(cellKey(cell)) });
  }
  put(cell: Cell, state: BlockState) {
    this.blocks.set(cellKey(cell), state);
  }
}

export function cellKey(c: Cell): string {
  return `${c.x},${c.y},${c.z}`;
}

export class FakeAimReader implements AimReader {
  dimensionId = nether;
  dimensionOf(_playerId: PlayerId) {
    return this.dimensionId;
  }
  target: ReturnType<AimReader["aim"]>;
  aim(_playerId: PlayerId) {
    return this.target;
  }
}

export class FakeBuildPlayers implements BuildPlayers {
  occupants = new Map<PlayerId, { dimensionId: DimensionId; feet: Cell }>();
  moves: { playerId: PlayerId; cell: Cell }[] = [];
  occupantOf(playerId: PlayerId) {
    return this.occupants.get(playerId);
  }
  moveTo(playerId: PlayerId, cell: Cell) {
    this.moves.push({ playerId, cell });
  }
}

export class FakeGroundProbe implements GroundProbe {
  topOf: (x: number, z: number, fromY: number) => number | undefined = (
    _x,
    _z,
    fromY,
  ) => fromY - 1;
  calls: {
    dimensionId: DimensionId;
    x: number;
    z: number;
    fromY: number;
    toY: number;
  }[] = [];
  topSolidY(
    dimensionId: DimensionId,
    x: number,
    z: number,
    fromY: number,
    toY: number,
  ) {
    this.calls.push({ dimensionId, x, z, fromY, toY });
    const top = this.topOf(x, z, fromY);
    return top !== undefined && top >= toY && top <= fromY ? top : undefined;
  }
}

export class FakeTapTargets implements TapTargets {
  readonly placements = new Map<PlayerId, TapTargetPlacement>();

  show(playerId: PlayerId, at: TapTargetPlacement): void {
    this.placements.set(playerId, at);
  }

  hide(playerId: PlayerId): void {
    this.placements.delete(playerId);
  }
}

export function fakeSyncTapTarget(): SyncTapTarget {
  return new SyncTapTarget(new FakeWorld(), new FakeTapTargets());
}

export function fakePlacerMemory() {
  return {
    placementOf: vi.fn<PlacerMemory["placementOf"]>(() => DEFAULT_PLACEMENT),
    remember: vi.fn<PlacerMemory["remember"]>(),
    typedNames: vi.fn<PlacerMemory["typedNames"]>(() => []),
    noteTyped: vi.fn<PlacerMemory["noteTyped"]>(),
  };
}
