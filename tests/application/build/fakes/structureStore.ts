import type {
  BuildStructureStore,
  CaptureMode,
  CaptureRefusal,
} from "../../../../src/application/build/ports/structures";
import { AIR, type BlockState } from "../../../../src/domain/build/blockState";
import {
  type CellBox,
  cellsOf,
  type Size,
  sizeOf,
} from "../../../../src/domain/build/box";
import {
  FACINGS,
  type Facing,
  facingVector,
} from "../../../../src/domain/build/rotation/facing";
import {
  NO_TURN,
  type QuarterTurn,
} from "../../../../src/domain/build/rotation/quarterTurn";
import {
  type StructureHandle,
  structureHandle,
} from "../../../../src/domain/build/structure/handle";
import { type Cell, cellOf } from "../../../../src/domain/shared/cells";
import type { DimensionId, PlayerId } from "../../../../src/domain/shared/ids";
import { localOffset } from "../../../../src/domain/shared/vec";
import type { FakeWorld } from "../fakes";

export type StructureCall =
  | { kind: "canPlace"; handle: StructureHandle; expectedSize?: Size }
  | {
      kind: "capture";
      dimensionId: DimensionId;
      box: CellBox;
      ownerId: PlayerId;
      mode: CaptureMode;
    }
  | {
      kind: "place";
      handle: StructureHandle;
      dimensionId: DimensionId;
      anchor: Cell;
      turn: QuarterTurn;
    }
  | { kind: "clearUncopyable"; dimensionId: DimensionId; box: CellBox }
  | { kind: "clearEntities"; dimensionId: DimensionId; box: CellBox }
  | { kind: "clearBlocks"; dimensionId: DimensionId; box: CellBox }
  | { kind: "discard"; handle: StructureHandle };

/** An in-memory BuildStructureStore that records every call. */
export class FakeStructureStore implements BuildStructureStore {
  readonly calls: StructureCall[] = [];
  /** Handles that were captured and not discarded yet. */
  readonly live = new Set<StructureHandle>();
  readonly sizes = new Map<StructureHandle, Size>();
  /** When set, every capture returns this refusal. */
  captureRefusal: CaptureRefusal | undefined;
  captureRefusals: (CaptureRefusal | undefined)[] = [];
  placeSucceeds = true;
  clearBlocksSucceeds = true;
  private counter = 0;
  private readonly blocks = new Map<
    StructureHandle,
    { at: Cell; state: BlockState }[]
  >();
  constructor(private readonly world?: FakeWorld) {}

  captureFrom(
    source: FakeWorld,
    dimensionId: DimensionId,
    box: CellBox,
    ownerId: PlayerId,
    mode: CaptureMode = "exact",
  ) {
    const handle = this.capture(dimensionId, box, ownerId, mode);
    if (handle !== "tooLarge" && handle !== "unreadable")
      this.save(handle, source, dimensionId, box);
    return handle;
  }

  private save(
    handle: StructureHandle,
    source: FakeWorld,
    dimensionId: DimensionId,
    box: CellBox,
  ) {
    this.blocks.set(
      handle,
      [...cellsOf(box)].map((cell) => ({
        at: cellOf({
          x: cell.x - box.min.x,
          y: cell.y - box.min.y,
          z: cell.z - box.min.z,
        }),
        state: source.stateAt(dimensionId, cell) ?? AIR,
      })),
    );
  }

  capture(
    dimensionId: DimensionId,
    box: CellBox,
    ownerId: PlayerId,
    mode: CaptureMode,
  ): StructureHandle | CaptureRefusal {
    this.calls.push({ kind: "capture", dimensionId, box, ownerId, mode });
    const refusal =
      this.captureRefusals.length > 0
        ? this.captureRefusals.shift()
        : this.captureRefusal;
    if (refusal !== undefined) return refusal;
    this.counter += 1;
    const handle = structureHandle(`fake_${ownerId}_${this.counter}`);
    this.live.add(handle);
    this.sizes.set(handle, sizeOf(box));
    if (this.world) this.save(handle, this.world, dimensionId, box);
    return handle;
  }

  canPlace(handle: StructureHandle, expectedSize?: Size): boolean {
    this.calls.push({ kind: "canPlace", handle, expectedSize });
    if (!this.live.has(handle)) return false;
    if (!expectedSize) return true;
    const size = this.sizes.get(handle);
    return (
      size !== undefined &&
      size.x === expectedSize.x &&
      size.y === expectedSize.y &&
      size.z === expectedSize.z
    );
  }

  place(
    handle: StructureHandle,
    dimensionId: DimensionId,
    anchor: Cell,
    turn: QuarterTurn = NO_TURN,
  ): boolean {
    this.calls.push({ kind: "place", handle, dimensionId, anchor, turn });
    if (!this.placeSucceeds || !this.live.has(handle)) return false;
    const saved = this.blocks.get(handle);
    const size = this.sizes.get(handle);
    if (this.world && saved && size) {
      const facing = facingVector(FACINGS[turn] as Facing);
      const corner = localOffset(facing, 1 - size.z, size.x - 1);
      // Bedrock anchors the rotated bounding box at its minimum (ADR 0245).
      const origin = {
        x: anchor.x - Math.min(0, corner.x),
        z: anchor.z - Math.min(0, corner.z),
      };
      for (const { at, state } of saved) {
        const offset = localOffset(facing, -at.z, at.x);
        this.world.setState(
          dimensionId,
          cellOf({
            x: origin.x + offset.x,
            y: anchor.y + at.y,
            z: origin.z + offset.z,
          }),
          state,
        );
      }
    }
    return true;
  }

  clearUncopyable(dimensionId: DimensionId, box: CellBox): void {
    this.calls.push({ kind: "clearUncopyable", dimensionId, box });
  }
  clearEntities(dimensionId: DimensionId, box: CellBox): void {
    this.calls.push({ kind: "clearEntities", dimensionId, box });
  }

  clearBlocks(dimensionId: DimensionId, box: CellBox): boolean {
    this.calls.push({ kind: "clearBlocks", dimensionId, box });
    if (this.clearBlocksSucceeds && this.world)
      for (const cell of cellsOf(box))
        this.world.setState(dimensionId, cell, AIR);
    return this.clearBlocksSucceeds;
  }

  discard(handle: StructureHandle): void {
    this.calls.push({ kind: "discard", handle });
    this.live.delete(handle);
    this.sizes.delete(handle);
    this.blocks.delete(handle);
  }
}
