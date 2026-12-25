import { vi } from "vitest";
import type { ChairWorld } from "../../../src/application/camp/ports/chair";
import type { ItemPayment } from "../../../src/application/shared/ports/itemPayment";
import {
  asChairId,
  type ChairId,
  type ChairKindId,
} from "../../../src/domain/camp/chair";
import { type Cell, cellKey } from "../../../src/domain/shared/cells";
import type { SnappedYaw } from "../../../src/domain/shared/facing";
import type { ItemReturn } from "../../../src/domain/shared/giveBack";
import {
  asDimensionId,
  type DimensionId,
  type PlayerId,
} from "../../../src/domain/shared/ids";
import type { Vec3 } from "../../../src/domain/shared/vec";

/** An in-memory ChairWorld: every cell is air unless listed in `solid`. */
export class FakeChairWorld implements ChairWorld {
  occupancy = { isOccupied: vi.fn(() => false) };
  solid = new Set<string>();
  vehicleSpace = new Set<string>();
  ownBlocks = new Set<string>();
  chairs = new Set<string>();
  creative = false;
  consumeResult = true;
  failSpawn = false;
  readonly refunded: { kind: ChairKindId; playerId: PlayerId; slot: number }[] =
    [];
  occupied = new Set<ChairId>();
  readonly consumed: { kind: ChairKindId; playerId: PlayerId; slot: number }[] =
    [];
  readonly spawned: { kind: ChairKindId; at: Vec3; yaw: SnappedYaw }[] = [];
  readonly removed: ChairId[] = [];
  readonly dropped: ChairId[] = [];
  readonly hints: {
    kind: ChairKindId;
    playerId: PlayerId;
    hitsLeft: number;
  }[] = [];

  isAir(_d: DimensionId, at: Cell): boolean {
    return !this.solid.has(cellKey(at));
  }
  isVehicleSpace(_d: DimensionId, cell: Cell): boolean {
    return this.vehicleSpace.has(cellKey(cell));
  }
  isOwnBlock(_d: DimensionId, at: Cell): boolean {
    return this.ownBlocks.has(cellKey(at));
  }
  hasChairAt(_kind: ChairKindId, _d: DimensionId, cell: Cell): boolean {
    return this.chairs.has(cellKey(cell));
  }
  paymentFor(kind: ChairKindId): ItemPayment {
    return {
      isCreative: () => this.creative,
      consumeItem: (playerId, slot) => {
        if (this.consumeResult) this.consumed.push({ kind, playerId, slot });
        return this.consumeResult;
      },
      refund: (playerId, slot) => {
        this.refunded.push({ kind, playerId, slot });
      },
    };
  }
  spawnChair(
    kind: ChairKindId,
    _d: DimensionId,
    at: Vec3,
    yaw: SnappedYaw,
  ): ChairId | undefined {
    if (this.failSpawn) return undefined;
    this.spawned.push({ kind, at, yaw });
    return asChairId("chair");
  }
  isOccupied(chairId: ChairId): boolean {
    return this.occupied.has(chairId);
  }
  removeChair(chairId: ChairId): void {
    this.removed.push(chairId);
  }
  itemReturnOf(chairId: ChairId, _hitter: PlayerId | undefined): ItemReturn {
    return {
      item: chairId,
      at: { x: 0, y: 0, z: 0 },
      dimension: asDimensionId("overworld"),
      receiver: undefined,
    };
  }
  returnItem({ item }: ItemReturn): void {
    this.dropped.push(asChairId(item));
  }
  showHitsLeft(kind: ChairKindId, playerId: PlayerId, hitsLeft: number): void {
    this.hints.push({ kind, playerId, hitsLeft });
  }
}
