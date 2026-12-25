import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { ticks } from "../../../src/domain/shared/ticks";
import { FormGuard } from "../../../src/infrastructure/shared/formGuard";
import { registerFormItem } from "../../../src/infrastructure/shared/formItem";

const game = vi.hoisted(() => ({
  air: vi.fn(),
  block: vi.fn(),
  entity: vi.fn(),
  run: vi.fn(),
  currentTick: 0,
}));

vi.mock("@minecraft/server", () => ({
  system: {
    run: game.run,
    get currentTick() {
      return game.currentTick;
    },
  },
  world: {
    beforeEvents: {
      itemUse: { subscribe: game.air },
      playerInteractWithBlock: { subscribe: game.block },
      playerInteractWithEntity: { subscribe: game.entity },
    },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  game.currentTick = 0;
});

const typeId = "test:form_item";

function fixture(
  claimsEntityPress?: Parameters<
    typeof registerFormItem
  >[0]["claimsEntityPress"],
) {
  const player = { id: "player", isValid: true };
  const target = { id: "target" };
  const open = vi.fn().mockResolvedValue(undefined);
  const guard = new FormGuard({ label: "Test", pressWindow: ticks(5) });
  registerFormItem({ typeId, guard, open, claimsEntityPress });

  return {
    player,
    target,
    open,
    airPress(heldType = typeId) {
      const event = {
        source: player,
        itemStack: { typeId: heldType },
        cancel: false,
      };
      game.air.mock.calls[0]?.[0](event);
      return event;
    },
    blockPress(isFirstEvent = true, heldType = typeId) {
      const event = {
        player,
        itemStack: { typeId: heldType },
        isFirstEvent,
        cancel: false,
      };
      game.block.mock.calls[0]?.[0](event);
      return event;
    },
    entityPress(heldType = typeId) {
      const event = {
        player,
        target,
        itemStack: { typeId: heldType },
        cancel: false,
      };
      game.entity.mock.calls[0]?.[0](event);
      return event;
    },
  };
}

it.each(["airPress", "blockPress"] as const)(
  "cancels %s and opens the form on the next tick",
  (press) => {
    const f = fixture();
    expect(f[press]().cancel).toBe(true);
    expect(f.open).not.toHaveBeenCalled();
    expect(game.run).toHaveBeenCalledOnce();
    game.run.mock.calls[0]?.[0]();
    expect(f.open).toHaveBeenCalledExactlyOnceWith(f.player.id);
  },
);

it("opens once when the same press emits air and block events", () => {
  const f = fixture();
  expect(f.airPress().cancel).toBe(true);
  expect(f.blockPress().cancel).toBe(true);
  expect(game.run).toHaveBeenCalledOnce();
  game.run.mock.calls[0]?.[0]();
  expect(f.open).toHaveBeenCalledExactlyOnceWith(f.player.id);
});

it("cancels held block repeats without reopening the form", async () => {
  const f = fixture();
  expect(f.blockPress().cancel).toBe(true);
  game.run.mock.calls[0]?.[0]();
  await Promise.resolve();
  await Promise.resolve();
  game.currentTick = 100;
  expect(f.blockPress(false).cancel).toBe(true);
  expect(game.run).toHaveBeenCalledOnce();
  expect(f.open).toHaveBeenCalledExactlyOnceWith(f.player.id);
});

it("ignores presses with other items", () => {
  const claimsEntityPress = vi.fn(() => true);
  const f = fixture(claimsEntityPress);
  const otherItem = "minecraft:stick";
  expect(f.airPress(otherItem).cancel).toBe(false);
  expect(f.blockPress(true, otherItem).cancel).toBe(false);
  expect(f.entityPress(otherItem).cancel).toBe(false);
  expect(claimsEntityPress).not.toHaveBeenCalled();
  expect(game.run).not.toHaveBeenCalled();
});

it("skips the form when the player leaves before the next tick", () => {
  const f = fixture();
  f.airPress();
  expect(game.run).toHaveBeenCalledOnce();
  f.player.isValid = false;
  game.run.mock.calls[0]?.[0]();
  expect(f.open).not.toHaveBeenCalled();
});

it("cancels a claimed entity press and opens the form on the next tick", () => {
  const claimsEntityPress = vi.fn(() => true);
  const f = fixture(claimsEntityPress);
  expect(f.entityPress().cancel).toBe(true);
  expect(claimsEntityPress).toHaveBeenCalledExactlyOnceWith(f.player, f.target);
  expect(f.open).not.toHaveBeenCalled();
  expect(game.run).toHaveBeenCalledOnce();
  game.run.mock.calls[0]?.[0]();
  expect(f.open).toHaveBeenCalledExactlyOnceWith(f.player.id);
});

it("leaves an unclaimed entity press alone", () => {
  const f = fixture(() => false);
  expect(f.entityPress().cancel).toBe(false);
  expect(game.run).not.toHaveBeenCalled();
});

it("subscribes to entity presses only when a claim callback is given", () => {
  fixture();
  expect(game.entity).not.toHaveBeenCalled();
});

it("recognizes only declared and registered item ids", async () => {
  const ids = fc
    .tuple(fc.string(), fc.string(), fc.string())
    .filter((values) => new Set(values).size === values.length);
  await fc.assert(
    fc.asyncProperty(ids, async ([declared, registered, other]) => {
      vi.resetModules();
      const items = await import("../../../src/infrastructure/shared/formItem");
      expect(items.opensOwnForm(declared)).toBe(false);
      expect(items.opensOwnForm(registered)).toBe(false);
      items.declareFormItem(declared);
      items.registerFormItem({
        typeId: registered,
        guard: new FormGuard({ label: "Test", pressWindow: ticks(5) }),
        open: vi.fn(),
      });
      expect(items.opensOwnForm(declared)).toBe(true);
      expect(items.opensOwnForm(registered)).toBe(true);
      expect(items.opensOwnForm(other)).toBe(false);
      expect(items.opensOwnForm(undefined)).toBe(false);
    }),
  );
});
