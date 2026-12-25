import { beforeEach, expect, it, vi } from "vitest";
import { FURNITURE_TOP_SYNC_TICKS } from "../../../src/domain/resort/furniture";
import { asFurnitureId } from "../../../src/domain/resort/ids";
import type { BedrockFurnitureWorld } from "../../../src/infrastructure/resort/bedrock/bedrockFurnitureWorld";
import { registerFurnitureTopLifecycle } from "../../../src/infrastructure/resort/bedrock/handlers/furnitureTopLifecycle";
import {
  DINING_TABLE_TOP,
  FURNITURE_IDS,
} from "../../../src/infrastructure/resort/identifiers";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { events, system } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => {
  resetFakeBedrock();
  vi.resetAllMocks();
});
function fixture() {
  const adapter = {
    remember: vi.fn(),
    entity: vi.fn(),
    layTop: vi.fn(),
    clearTop: vi.fn(() => true),
    ownerAt: vi.fn(),
  };
  const dimension = {
    getBlock: vi.fn(() => ({ typeId: "minecraft:air" }) as object | undefined),
  };
  const entity = {
    id: "table",
    typeId: FURNITURE_IDS.dining_table.entity,
    dimension,
    location: { x: 0, y: 64, z: 0 },
  };
  fakeBedrock.world.getDimension.mockImplementation((name: string) => ({
    getEntities: ({ type }: { type: string }) =>
      type === FURNITURE_IDS.dining_table.entity
        ? [{ ...entity, id: name }]
        : [],
  }));
  registerFurnitureTopLifecycle(adapter as unknown as BedrockFurnitureWorld);
  const scan = () => system.runInterval.mock.calls[0]?.[0]();
  const remove = () => {
    events.handlers("world.beforeEvents.entityRemove").at(-1)?.({
      removedEntity: entity,
    });
    system.run.mock.calls.at(-1)?.[0]();
  };
  return { adapter, dimension, entity, scan, remove };
}
it("remembers only top-bearing furniture and restores it on the configured interval", () => {
  const f = fixture();
  events.handlers("world.afterEvents.entityLoad").at(-1)?.({
    entity: { ...f.entity, typeId: FURNITURE_IDS.dining_chair.entity },
  });
  expect(f.adapter.remember).not.toHaveBeenCalled();
  events.handlers("world.afterEvents.entityLoad").at(-1)?.({
    entity: f.entity,
  });
  expect(f.adapter.remember).toHaveBeenCalledWith(f.entity);
  expect(system.runInterval).toHaveBeenCalledWith(
    expect.any(Function),
    FURNITURE_TOP_SYNC_TICKS,
  );
  f.scan();
  for (const table of ["overworld", "nether", "the_end"]) {
    expect(f.adapter.layTop).toHaveBeenCalledWith(asFurnitureId(table));
  }
});
it("defers cleanup and retries both unavailable origins and incomplete clears", () => {
  const f = fixture();
  f.dimension.getBlock.mockReturnValue(undefined);
  events.handlers("world.beforeEvents.entityRemove").at(-1)?.({
    removedEntity: f.entity,
  });
  expect(f.adapter.clearTop).not.toHaveBeenCalled();
  system.run.mock.calls[0]?.[0]();
  expect(f.adapter.clearTop).not.toHaveBeenCalled();
  f.dimension.getBlock.mockReturnValue({});
  f.adapter.clearTop.mockReturnValue(false);
  f.scan();
  expect(f.adapter.clearTop).toHaveBeenCalledTimes(1);
  f.adapter.clearTop.mockReturnValue(true);
  f.scan();
  f.scan();
  expect(f.adapter.clearTop).toHaveBeenCalledTimes(2);
});
it("preserves a table that loads again before deferred removal cleanup", () => {
  const f = fixture();
  f.adapter.entity.mockReturnValue(f.entity);
  f.remove();
  f.scan();
  expect(f.adapter.clearTop).not.toHaveBeenCalled();
});
it("cancels owned tabletop breaks through the laid-block guard", () => {
  const f = fixture();
  const event = {
    block: { typeId: DINING_TABLE_TOP, location: f.entity.location },
    dimension: { id: "overworld" },
    cancel: false,
  };
  const breaking = events
    .handlers("world.beforeEvents.playerBreakBlock")
    .at(-1);
  breaking?.(event);
  expect(event.cancel).toBe(false);
  f.adapter.ownerAt.mockImplementation((_dimension, _cell, typeId) =>
    typeId === DINING_TABLE_TOP ? asFurnitureId("table") : undefined,
  );
  breaking?.(event);
  expect(event.cancel).toBe(true);
  event.cancel = false;
  event.block.typeId = "minecraft:stone";
  breaking?.(event);
  expect(event.cancel).toBe(false);
});
