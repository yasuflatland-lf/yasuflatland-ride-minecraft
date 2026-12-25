import { vi } from "vitest";
import type {
  ParasolTakeBackWorld,
  ParasolWorld,
} from "../../../src/application/resort/ports/parasolWorld";
import { asParasolId } from "../../../src/domain/resort/ids";
import type { Cell } from "../../../src/domain/shared/cells";
import { asDimensionId, type PlayerId } from "../../../src/domain/shared/ids";

export function fakeParasolWorld() {
  return {
    isAir: vi.fn<ParasolWorld["isAir"]>(() => true),
    occupancy: { isOccupied: vi.fn(() => false) },
    isOwnBlock: vi.fn(() => false),
    isSolidTop: vi.fn<ParasolWorld["isSolidTop"]>(() => true),
    isVehicleSpace: vi.fn<ParasolWorld["isVehicleSpace"]>(() => false),
    isCampSpace: vi.fn<ParasolWorld["isCampSpace"]>(() => false),
    baseCellsNear: vi.fn((): Cell[] => []),
    isCreative: vi.fn(() => false),
    consumeItem: vi.fn(() => true),
    spawn: vi.fn(
      () => asParasolId("parasol") as ReturnType<ParasolWorld["spawn"]>,
    ),
    refund: vi.fn(),
    showBlocked: vi.fn(),
    layCeiling: vi.fn(),
    clearCeiling: vi.fn(),
    itemReturnOf: vi.fn((item: string, receiver: PlayerId | undefined) => ({
      item,
      dimension: asDimensionId("overworld"),
      at: { x: 0, y: 0, z: 0 },
      receiver,
    })),
    returnItem: vi.fn(),
    remove: vi.fn(),
    showHitsLeft: vi.fn(),
    showTaken: vi.fn(),
  } satisfies ParasolWorld & ParasolTakeBackWorld;
}
