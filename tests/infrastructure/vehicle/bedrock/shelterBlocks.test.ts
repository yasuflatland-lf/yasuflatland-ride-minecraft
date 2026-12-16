import type { Entity } from "@minecraft/server";
import { expect, it, vi } from "vitest";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId, asVehicleId } from "../../../../src/domain/shared/ids";
import { OPEN_RAIN_BLOCK } from "../../../../src/infrastructure/shared/identifiers";
import { ShelterBlocks } from "../../../../src/infrastructure/vehicle/bedrock/shelterBlocks";
import { blockGrid } from "../../../support/blockGrid";

vi.mock("@minecraft/server", () => ({
  BlockPermutation: { resolve: (typeId: string) => ({ typeId }) },
}));
const id = asVehicleId("car");
const dim = asDimensionId("overworld");
const roof = cellOf({ x: 0, y: 3, z: 0 });
const next = cellOf({ ...roof, x: 1 });
function setup() {
  const grid = blockGrid();
  const getBlock = vi.fn(
    (cell: typeof roof) =>
      grid.getBlock(cell) as ReturnType<typeof grid.getBlock> | undefined,
  );
  const saved = new Map<string, unknown>();
  const car = {
    id,
    isValid: true,
    location: { x: 0, y: 0, z: 0 },
    dimension: { id: dim, getBlock },
    getDynamicProperty: vi.fn((key: string) => saved.get(key)),
    setDynamicProperty: (key: string, value: unknown) => saved.set(key, value),
  } as unknown as Entity;
  return { grid, car, getBlock, blocks: new ShelterBlocks(() => false) };
}

it("covers air directly over the SUV, skips camp space and guards only its own cells", () => {
  const { grid, car } = setup();
  let camp = true;
  const blocks = new ShelterBlocks((_, cell) => camp && cell.x === 1);
  blocks.keep(id, car, [roof, next]);
  expect(grid.typeAt(roof)).toBe(OPEN_RAIN_BLOCK);
  expect(grid.typeAt(next)).toBe("minecraft:air");
  expect(blocks.ownerOf(dim, roof, OPEN_RAIN_BLOCK)).toBe(id);
  expect(blocks.ownerOf(dim, next, OPEN_RAIN_BLOCK)).toBeUndefined();
  camp = false;
  blocks.keep(id, car, [roof, next]);
  expect(grid.typeAt(next)).toBe(OPEN_RAIN_BLOCK);
  grid.getBlock(next).setType("minecraft:stone");
  blocks.keep(id, car, []);
  expect(grid.typeAt(next)).toBe("minecraft:stone");
  expect(grid.typeAt(roof)).toBe("minecraft:air");
});

it("rechecks an unchanged set only after 20 ticks and repairs holes", () => {
  const { grid, car, getBlock, blocks } = setup();
  blocks.keep(id, car, [roof, next]);
  grid.getBlock(roof).setType("minecraft:air");
  getBlock.mockClear();
  for (let i = 1; i < 20; i++) blocks.keep(id, car, [next, roof]);
  expect(getBlock).not.toHaveBeenCalled();
  blocks.keep(id, car, [next, roof]);
  expect(grid.typeAt(roof)).toBe(OPEN_RAIN_BLOCK);
});

it("clears saved cells on the first empty tick after reload and stops reading", () => {
  const { grid, car, blocks } = setup();
  blocks.keep(id, car, [roof]);
  expect(car.getDynamicProperty("yasu_ride:shelter_cells")).toBeDefined();
  const reload = new ShelterBlocks(() => false);
  reload.keep(id, car, []);
  expect(grid.typeAt(roof)).toBe("minecraft:air");
  vi.mocked(car.getDynamicProperty).mockClear();
  for (let i = 0; i < 40; i++) reload.keep(id, car, []);
  expect(car.getDynamicProperty).not.toHaveBeenCalled();
});

it("shares the retry timer across unload sweeps and release", () => {
  const { grid, car, getBlock, blocks } = setup();
  blocks.keep(id, car, [roof]);
  getBlock.mockReturnValueOnce(undefined);
  blocks.sweepGone(new Set());
  blocks.release(id, undefined);
  for (let i = 1; i < 20; i++) blocks.sweepGone(new Set());
  expect(grid.typeAt(roof)).toBe(OPEN_RAIN_BLOCK);
  blocks.sweepGone(new Set());
  expect(grid.typeAt(roof)).toBe("minecraft:air");
});

it("retries an inaccessible cell after 20 empty ticks", () => {
  const { grid, car, getBlock, blocks } = setup();
  blocks.keep(id, car, [roof]);
  getBlock.mockReturnValueOnce(undefined);
  blocks.keep(id, car, []);
  for (let i = 1; i < 20; i++) blocks.keep(id, car, []);
  expect(grid.typeAt(roof)).toBe(OPEN_RAIN_BLOCK);
  blocks.keep(id, car, []);
  expect(grid.typeAt(roof)).toBe("minecraft:air");
});
