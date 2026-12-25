import {
  type Block,
  BlockPermutation,
  type Dimension,
  type Entity,
} from "@minecraft/server";
import { type Cell, cellKey, cellOf } from "../../../domain/shared/cells";
import { asDimensionId, type DimensionId } from "../../../domain/shared/ids";
import {
  type LaidCell,
  litLevel,
  relayCells,
} from "../../../domain/shared/laidCells";
import type { Ticks } from "../../../domain/shared/ticks";
import { AIR_BLOCK } from "../identifiers";
import { isLightBlock, lightBlockId, lightLevelOf } from "./lightBlocks";
import type { LightClaimant, LightClaims } from "./lightClaims";

/** How one feature's blocks are named, placed, compared, and saved. */
export interface CellCodec<B> {
  /** Dynamic property on the holder entity that saves the laid cells as a JSON array. */
  readonly property: string;
  readonly intoAirOnly?: boolean;
  /** Rewrites one saved entry from an older build's shape; returns anything else unchanged. */
  upgrade(saved: unknown): unknown;
  isCell(value: unknown): value is LaidCell<B>;
  /** Converts a domain cell to its saved representation when it differs. */
  encode?(cell: LaidCell<B>): unknown;
  same(a: B, b: B): boolean;
  /** The exact block id laid for `block`, light level included (ADR 0115). */
  blockIdOf(block: B): string;
  lightLevelOf?(block: B): number;
  permutationOf(block: B): BlockPermutation;
}

/** The entity that owns laid cells and saves them. */
export type CellHolder = Pick<
  Entity,
  "dimension" | "isValid" | "getDynamicProperty" | "setDynamicProperty"
>;

interface DimensionCells<B> {
  dimension: Dimension;
  cells: LaidCell<B>[];
}

interface Laid<B> extends DimensionCells<B> {
  // Only the current dimension is saved on the holder.
  elsewhere: Map<string, DimensionCells<B>>;
  /** Lays left until the laid cells are read again for blocks the world lost (ADR 0096). */
  recheckIn: number;
  saveFailed: boolean;
}

// The cells a holder laid are saved on the entity, so a /reload or a restart
// can still clear them.
export function savedLaidCells<B>(
  holder: Pick<Entity, "getDynamicProperty">,
  codec: CellCodec<B>,
): LaidCell<B>[] {
  const raw = holder.getDynamicProperty(codec.property);
  if (typeof raw !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((v) => codec.upgrade(v)).filter((v) => codec.isCell(v));
  } catch {
    return [];
  }
}

function writeLight(block: Block, level: number): void {
  if (
    (block.isAir || isLightBlock(block)) &&
    lightLevelOf(block.typeId) !== level
  )
    block.setPermutation(BlockPermutation.resolve(lightBlockId(level)));
}

export class CellLayer<Owner extends string, B> implements LightClaimant {
  private readonly claims?: LightClaims;
  private readonly laid = new Map<Owner, Laid<B>>();
  constructor(
    private readonly codec: CellCodec<B>,
    private readonly recheckTicks: Ticks,
    claims?: LightClaims,
  ) {
    if (claims && codec.lightLevelOf) {
      this.claims = claims;
      claims.join(this);
    }
  }

  levelAt(dimensionId: DimensionId, cell: Cell): number | undefined {
    if (!this.codec.lightLevelOf) return undefined;
    const key = cellKey(cell);
    let brightest: number | undefined;
    for (const entry of this.laid.values()) {
      for (const held of this.cellsIn(entry, dimensionId)) {
        if (cellKey(held) === key)
          brightest = litLevel(brightest, this.codec.lightLevelOf(held.block));
      }
    }
    return brightest;
  }

  private expectedLevel(dimension: Dimension, cell: LaidCell<B>) {
    if (!this.claims || !this.codec.lightLevelOf) return undefined;
    return litLevel(
      this.codec.lightLevelOf(cell.block),
      this.claims.brightestOther(this, asDimensionId(dimension.id), cell),
    );
  }

  /** A restored vehicle can query ownership before its first lay tick. */
  restore(owner: Owner, holder: CellHolder): readonly LaidCell<B>[] {
    const entry = this.laid.get(owner);
    if (entry) return this.cellsIn(entry, holder.dimension.id);
    const restored = this.load(holder);
    if (restored.cells.length > 0) this.laid.set(owner, restored);
    return restored.cells;
  }

  private load(holder: CellHolder): Laid<B> {
    return {
      dimension: holder.dimension,
      cells: savedLaidCells(holder, this.codec),
      elsewhere: new Map(),
      recheckIn: 0,
      saveFailed: false,
    };
  }

  private cellsIn(entry: Laid<B>, id: string): readonly LaidCell<B>[] {
    return entry.dimension.id === id
      ? entry.cells
      : (entry.elsewhere.get(id)?.cells ?? []);
  }

  /** The owner that laid this cell, while the world still holds the block it laid there (ADR 0096). */
  laidBlockOwner(
    dimensionId: DimensionId,
    cell: Cell,
    typeId: string,
  ): Owner | undefined {
    return this.ownerOf(
      dimensionId,
      cell,
      (block) => this.codec.blockIdOf(block) === typeId,
    );
  }

  /** The owner that laid a cell at `cell` whose block `accepts` takes (any block when omitted). */
  ownerOf(
    dimensionId: DimensionId,
    cell: Cell,
    accepts: (block: B) => boolean = () => true,
  ): Owner | undefined {
    const key = cellKey(cell);
    for (const [owner, entry] of this.laid)
      if (
        this.cellsIn(entry, dimensionId).some(
          (c) => accepts(c.block) && cellKey(c) === key,
        )
      )
        return owner;
    return undefined;
  }

  held(owner: Owner, holder: CellHolder): readonly LaidCell<B>[] {
    const entry = this.laid.get(owner);
    return entry
      ? this.cellsIn(entry, holder.dimension.id)
      : savedLaidCells(holder, this.codec);
  }

  heldKeys(owner: Owner, holder: CellHolder): ReadonlySet<string> {
    return new Set(this.held(owner, holder).map(cellKey));
  }

  forget(owner: Owner): void {
    this.laid.delete(owner);
  }

  clear(
    owner: Owner,
    holder: CellHolder | undefined,
    warn?: (error: unknown) => void,
  ): readonly LaidCell<B>[] {
    try {
      this.lay(owner, holder, []);
    } catch (error) {
      if (!warn) throw error;
      warn(error);
    }
    const entry = this.laid.get(owner);
    if (!entry) return [];
    return [
      ...entry.cells,
      ...Array.from(entry.elsewhere.values()).flatMap(({ cells }) => cells),
    ];
  }

  /** `holder` is undefined when the entity is gone; its cells are then only cleared. */
  lay(
    owner: Owner,
    holder: CellHolder | undefined,
    wanted: readonly LaidCell<B>[],
  ): void {
    let entry = this.laid.get(owner);
    if (!entry) {
      if (!holder) return;
      entry = this.load(holder);
    }
    const before = JSON.stringify(entry.cells);
    const moved = holder && holder.dimension.id !== entry.dimension.id;
    if (moved) {
      const { dimension, cells, elsewhere } = entry;
      if (cells.length) elsewhere.set(dimension.id, { dimension, cells });
      entry.dimension = holder.dimension;
      entry.cells = elsewhere.get(holder.dimension.id)?.cells ?? [];
      elsewhere.delete(holder.dimension.id);
      entry.recheckIn = 0;
    }
    this.retryElsewhere(entry);
    const recheck = !!holder && wanted.length > 0 && this.recheckDue(entry);
    this.update(entry, holder ? wanted : [], recheck);
    this.laid.set(owner, entry);
    if (
      holder?.isValid &&
      (moved || entry.saveFailed || JSON.stringify(entry.cells) !== before)
    ) {
      entry.saveFailed = true;
      holder.setDynamicProperty(
        this.codec.property,
        entry.cells.length > 0
          ? JSON.stringify(
              entry.cells.map((cell) => this.codec.encode?.(cell) ?? cell),
            )
          : undefined,
      );
      entry.saveFailed = false;
    }
    if (
      entry.cells.length === 0 &&
      entry.elsewhere.size === 0 &&
      (!entry.saveFailed || holder === undefined)
    )
      this.laid.delete(owner);
  }

  /**
   * Clears the cells of holders that are gone, and retries the cells left in
   * a dimension a holder has left. A holder removed as its chunk loads may
   * have laid cells in chunks that are not loaded yet, and nothing else asks
   * for its id again (ADR 0038).
   */
  clearGone(live: ReadonlySet<Owner>): void {
    for (const [id, entry] of this.laid) {
      this.retryElsewhere(entry);
      const gone = !live.has(id);
      if (gone) this.update(entry, []);
      if (
        !entry.cells.length &&
        !entry.elsewhere.size &&
        (gone || !entry.saveFailed)
      )
        this.laid.delete(id);
    }
  }

  private retryElsewhere(entry: Laid<B>): void {
    for (const [id, pending] of entry.elsewhere) {
      this.update(pending, []);
      if (!pending.cells.length) entry.elsewhere.delete(id);
    }
  }

  private recheckDue(entry: Laid<B>): boolean {
    if (entry.recheckIn > 0) {
      entry.recheckIn--;
      return false;
    }
    entry.recheckIn = this.recheckTicks - 1;
    return true;
  }

  private lost(dimension: Dimension, cell: LaidCell<B>): boolean {
    try {
      const b = dimension.getBlock(cellOf(cell));
      if (!b) return false;
      if (b.isAir) return true;
      if (this.codec.intoAirOnly || !isLightBlock(b)) return false;
      const expected = this.expectedLevel(dimension, cell);
      return expected === undefined
        ? b.typeId !== this.codec.blockIdOf(cell.block)
        : lightLevelOf(b.typeId) !== expected;
    } catch {
      // Unloaded chunk or outside the world: read it again on a later check.
      return false;
    }
  }

  private update(
    entry: DimensionCells<B>,
    wanted: readonly LaidCell<B>[],
    recheck = false,
  ): void {
    const { clear, place } = relayCells(
      entry.cells,
      wanted,
      this.codec.same,
      (c) => recheck && this.lost(entry.dimension, c),
    );
    const cleared = new Set<string>();
    for (const c of clear) {
      try {
        const b = entry.dimension.getBlock(cellOf(c));
        // getBlock may also return undefined for an unloaded chunk; keep the
        // cell then too.
        if (!b) continue;
        const other = this.claims?.brightestOther(
          this,
          asDimensionId(entry.dimension.id),
          c,
        );
        if (other !== undefined) writeLight(b, other);
        else if (b.typeId === this.codec.blockIdOf(c.block)) {
          if (this.codec.intoAirOnly)
            b.setPermutation(BlockPermutation.resolve(AIR_BLOCK));
          else b.setType(AIR_BLOCK);
        }
        cleared.add(cellKey(c));
      } catch {
        // Unloaded chunk: keep the cell and clear it on a later tick.
      }
    }
    const cells = new Map(
      entry.cells
        .filter((c) => !cleared.has(cellKey(c)))
        .map((c) => [cellKey(c), c]),
    );
    for (const c of place) {
      try {
        const b = entry.dimension.getBlock(cellOf(c));
        if (!b) continue;
        const before = cells.get(cellKey(c));
        const ownBlock =
          before !== undefined &&
          b.typeId === this.codec.blockIdOf(before.block);
        if (
          !b.isAir &&
          !ownBlock &&
          (this.codec.intoAirOnly || !isLightBlock(b))
        )
          continue;
        const expected = this.expectedLevel(entry.dimension, c);
        if (expected === undefined)
          b.setPermutation(this.codec.permutationOf(c.block));
        else writeLight(b, expected);
        cells.set(cellKey(c), c);
      } catch {
        // Unloaded chunk or outside the world: retry placement on a later tick.
      }
    }
    entry.cells = [...cells.values()];
  }
}
