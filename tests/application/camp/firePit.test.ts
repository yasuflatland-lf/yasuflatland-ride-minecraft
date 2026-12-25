import { expect, it, vi } from "vitest";
import { HitFirePit } from "../../../src/application/camp/hitFirePit";
import { PlaceFirePit } from "../../../src/application/camp/placeFirePit";
import type { FirePitWorld } from "../../../src/application/camp/ports/firePit";
import { ToggleFirePit } from "../../../src/application/camp/toggleFirePit";
import { asFirePitId } from "../../../src/domain/camp/firePit";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";

const pit = asFirePitId("pit");
const player = asPlayerId("player");
const dimension = asDimensionId("overworld");

function fixture(failSpawn = false) {
  let lit = false;
  const wearFlintAndSteel = vi.fn();
  const world = {
    isAir: () => true,
    occupancy: { isOccupied: vi.fn(() => false) },
    isOwnBlock: () => false,
    isVehicleSpace: () => false,
    hasFirePitNear: () => false,
    isCreative: vi.fn(() => false),
    consumeItem: vi.fn(() => true),
    refund: vi.fn(),
    spawnFirePit: vi.fn(() => (failSpawn ? undefined : pit)),
    isCovered: vi.fn(() => false),
    showCoveredHint: vi.fn(),
    isLit: () => lit,
    setLit: vi.fn((_id, value: boolean) => {
      lit = value;
    }),
    wearFlintAndSteel,
    itemReturnOf: vi.fn((item: string) => ({
      item,
      dimension: asDimensionId("overworld"),
      at: { x: 0, y: 0, z: 0 },
    })),
    returnItem: vi.fn(),
    removeFirePit: vi.fn(),
    showHitsLeft: vi.fn(),
  } satisfies FirePitWorld;
  return {
    actions: {
      place: new PlaceFirePit(world),
      toggle: new ToggleFirePit(world),
      hit: new HitFirePit(world),
    },
    world,
    wearFlintAndSteel,
  };
}

it("requires ordinary flint and steel to light an unlit pit, then extinguishes on any tap", () => {
  const { actions, world, wearFlintAndSteel } = fixture();
  expect(actions.toggle.execute(pit, player, false, 2)).toBe(false);
  expect(world.setLit).not.toHaveBeenCalled();
  expect(actions.toggle.execute(pit, player, true, 2)).toBe(true);
  expect(world.setLit).toHaveBeenLastCalledWith(pit, true);
  expect(wearFlintAndSteel).toHaveBeenCalledWith(player, 2);
  expect(wearFlintAndSteel).toHaveBeenCalledTimes(1);
  expect(actions.toggle.execute(pit, player, false, 2)).toBe(true);
  expect(world.setLit).toHaveBeenLastCalledWith(pit, false);
  expect(wearFlintAndSteel).toHaveBeenCalledTimes(1);
});

it("places on clear ground outside vehicle space and folds back after three hits", () => {
  const { actions, world } = fixture();
  const block = cellOf({ x: 4, y: 60, z: 5 });
  expect(
    actions.place.execute({ player, dimension, block, yaw: 47, slot: 1 }),
  ).toBe(true);
  expect(world.spawnFirePit).toHaveBeenCalledWith(
    dimension,
    { x: 4.5, y: 61, z: 5.5 },
    90,
  );
  expect(actions.hit.execute(pit, player, 1)).toBe(false);
  expect(actions.hit.execute(pit, player, 2)).toBe(false);
  expect(actions.hit.execute(pit, player, 3)).toBe(true);
  expect(world.showHitsLeft.mock.calls).toEqual([
    [player, 2],
    [player, 1],
  ]);
  expect(world.itemReturnOf).toHaveBeenCalledExactlyOnceWith(pit);
  expect(world.returnItem).toHaveBeenCalledOnce();
  expect(world.removeFirePit).toHaveBeenCalledExactlyOnceWith(pit);
  expect(world.removeFirePit).toHaveBeenCalledBefore(world.returnItem);
});

it("refuses covered hits without advancing or resetting the fold counter", () => {
  for (const previousHits of [0, 1, 2]) {
    const { actions, world } = fixture();
    for (let tick = 1; tick <= previousHits; tick++)
      expect(actions.hit.execute(pit, player, tick)).toBe(false);
    world.showHitsLeft.mockClear();
    world.isCovered.mockReturnValue(true);
    for (let tick = 3; tick <= 5; tick++)
      expect(actions.hit.execute(pit, player, tick)).toBe(false);
    expect(actions.hit.execute(pit, undefined, 6)).toBe(false);
    expect(world.returnItem).not.toHaveBeenCalled();
    expect(world.removeFirePit).not.toHaveBeenCalled();
    expect(world.showHitsLeft).not.toHaveBeenCalled();
    expect(world.showCoveredHint).toHaveBeenCalledTimes(3);
    expect(world.showCoveredHint).toHaveBeenLastCalledWith(player);
    world.isCovered.mockReturnValue(false);
    for (let hit = 1; hit <= 3 - previousHits; hit++)
      expect(actions.hit.execute(pit, player, 6 + hit)).toBe(
        hit === 3 - previousHits,
      );
    expect(world.itemReturnOf).toHaveBeenCalledExactlyOnceWith(pit);
    expect(world.returnItem).toHaveBeenCalledOnce();
    expect(world.removeFirePit).toHaveBeenCalledExactlyOnceWith(pit);
  }
});

it("refuses when other gear stands in its cells and keeps the item", () => {
  const { actions, world } = fixture();
  vi.mocked(world.occupancy.isOccupied).mockReturnValue(true);
  expect(
    actions.place.execute({
      player,
      dimension,
      block: cellOf({ x: 4, y: 60, z: 5 }),
      yaw: 0,
      slot: 0,
    }),
  ).toBe(false);
  expect(world.occupancy.isOccupied).toHaveBeenCalledExactlyOnceWith(
    dimension,
    [{ x: 4, y: 61, z: 5 }],
  );
  expect(world.consumeItem).not.toHaveBeenCalled();
  expect(world.spawnFirePit).not.toHaveBeenCalled();
});
