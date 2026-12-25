import { vi } from "vitest";
import type {
  BeachChairTakeBackWorld,
  BeachChairWorld,
} from "../../../src/application/resort/ports/beachChairWorld";
import { asBeachChairId } from "../../../src/domain/resort/ids";
import { asDimensionId, type PlayerId } from "../../../src/domain/shared/ids";

export function fakeBeachChairWorld() {
  return {
    isAir: vi.fn<BeachChairWorld["isAir"]>(() => true),
    occupancy: { isOccupied: vi.fn(() => false) },
    isOwnBlock: vi.fn(() => false),
    isSolidTop: vi.fn<BeachChairWorld["isSolidTop"]>(() => true),
    isVehicleSpace: vi.fn<BeachChairWorld["isVehicleSpace"]>(() => false),
    isCampSpace: vi.fn<BeachChairWorld["isCampSpace"]>(() => false),
    resortGearCells: vi.fn<BeachChairWorld["resortGearCells"]>(() => []),
    isCreative: vi.fn(() => false),
    consumeItem: vi.fn(() => true),
    spawn: vi.fn(
      () => asBeachChairId("chair") as ReturnType<BeachChairWorld["spawn"]>,
    ),
    refund: vi.fn(),
    showBlocked: vi.fn(),
    state: vi.fn<BeachChairTakeBackWorld["state"]>(() => ({
      form: "chair",
      occupied: false,
      somethingOnTop: false,
    })),
    showRefused: vi.fn(),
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
  } satisfies BeachChairWorld & BeachChairTakeBackWorld;
}
