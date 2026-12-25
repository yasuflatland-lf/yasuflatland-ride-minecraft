import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { OpenToolbox } from "../../../src/application/toolbox/openToolbox";
import type {
  ToolboxInventory,
  ToolboxMenus,
} from "../../../src/application/toolbox/ports";
import { PutToolsAway } from "../../../src/application/toolbox/putToolsAway";
import { asPlayerId } from "../../../src/domain/shared/ids";
import type { CarriedStack } from "../../../src/domain/toolbox/carried";
import {
  asToolItemId,
  defineStock,
  type StockItem,
  type Supply,
  TAKE_ALL_GROUPS,
  TOOLBOX_GROUPS,
  type ToolboxGroup,
  type ToolboxStock,
  type ToolItemId,
} from "../../../src/domain/toolbox/stock";

const player = asPlayerId("player");
const wand = "wand" as ToolItemId;
const undo = "undo" as ToolItemId;
const glass = "glass" as ToolItemId;
const ride = "ride" as ToolItemId;
const warpBlock = "yasu_build:warp_block" as ToolItemId;
const toolboxId = "yasu_ride:toolbox" as ToolItemId;
const defaultStock = defineStock({
  vehicles: [{ id: ride, supply: "each" }],
  building: [
    { id: wand, supply: "single" },
    { id: undo, supply: "single" },
    { id: glass, supply: "single" },
  ],
  warp: [{ id: warpBlock, supply: "each" }],
  equipment: [{ id: "nav" as ToolItemId, supply: "single" }],
});

function fixture(stock: ToolboxStock = defaultStock) {
  const menus = {
    chooseGroup: vi
      .fn<ToolboxMenus["chooseGroup"]>()
      .mockResolvedValue("building"),
    chooseItem: vi.fn<ToolboxMenus["chooseItem"]>().mockResolvedValue("all"),
  };
  const stacks: CarriedStack[] = [];
  const inventory = {
    stacks: vi.fn<ToolboxInventory["stacks"]>(() => stacks),
    heldSlot: vi.fn<ToolboxInventory["heldSlot"]>(() => 0),
    clear: vi.fn<ToolboxInventory["clear"]>(),
    give: vi.fn(),
  };
  const feedback = {
    alreadyCarried: vi.fn(),
    putAway: vi.fn(),
    nothingToPutAway: vi.fn(),
  };
  const putToolsAway = new PutToolsAway(stock, toolboxId, inventory, feedback);
  const flow = new OpenToolbox(stock, menus, inventory, feedback, (playerId) =>
    putToolsAway.run(playerId),
  );
  return {
    menus,
    stacks,
    inventory,
    feedback,
    putAway: () => putToolsAway.run(player),
    run: () => flow.run(player),
  };
}

it.each(["chooseGroup", "chooseItem"] as const)(
  "ends on cancellation at %s",
  async (step) => {
    const { menus, run, inventory, feedback } = fixture();
    menus[step].mockResolvedValue(undefined);
    await run();
    expect(menus.chooseGroup).toHaveBeenCalledTimes(1);
    expect(menus.chooseItem).toHaveBeenCalledTimes(
      step === "chooseGroup" ? 0 : 1,
    );
    expect(inventory.stacks).not.toHaveBeenCalled();
    expect(inventory.give).not.toHaveBeenCalled();
    expect(feedback.alreadyCarried).not.toHaveBeenCalled();
  },
);

function expected(
  items: readonly StockItem[],
  choice: ToolItemId | "all",
  carried: ReadonlySet<string>,
  takeAll: boolean,
) {
  if (choice === "all" && !takeAll) return undefined;
  const ids: ToolItemId[] = [];
  for (const { id, supply } of items) {
    if (choice !== "all" && choice !== id) continue;
    if (supply === "single" && carried.has(id)) continue;
    ids.push(id);
  }
  return ids;
}

function groupItems(group: ToolboxGroup) {
  return fc
    .array(fc.constantFrom<Supply>("each", "single"), { maxLength: 5 })
    .map((supplies) =>
      supplies.map((supply, index) => ({
        id: asToolItemId(`${group}:${index}`),
        supply,
      })),
    );
}

it("hands out what the supply model says", async () => {
  // Build the stock directly so an empty group can reach the menu.
  const stock = fc.record({
    vehicles: groupItems("vehicles"),
    building: groupItems("building"),
    warp: groupItems("warp"),
    equipment: groupItems("equipment"),
  });
  const answers = fc
    .record({
      stock,
      // List Take all groups twice to favor runs where Take all can deliver items.
      group: fc.constantFrom(...TOOLBOX_GROUPS, ...TAKE_ALL_GROUPS),
    })
    .chain(({ stock, group }) => {
      const ids = Object.values(stock)
        .flat()
        .map((item) => item.id);
      const choices = stock[group].map((item) => item.id);
      const all = fc.constant("all" as const);
      return fc.record({
        stock: fc.constant(stock),
        group: fc.constant(group),
        carried: fc.subarray([...ids, "minecraft:stone", "minecraft:apple"]),
        choice: choices.length
          ? fc.oneof(all, fc.constantFrom(...choices))
          : all,
      });
    });

  await fc.assert(
    fc.asyncProperty(answers, async ({ stock, group, carried, choice }) => {
      const { menus, inventory, feedback, run } = fixture(stock);
      menus.chooseGroup.mockResolvedValue(group);
      menus.chooseItem.mockResolvedValue(choice);
      inventory.stacks.mockReturnValue(
        carried.map((id, slot) => ({ id, slot, amount: 1 })),
      );
      const ids = expected(
        stock[group],
        choice,
        new Set(carried),
        TAKE_ALL_GROUPS.includes(group),
      );

      await run();
      if (ids?.length) {
        expect(inventory.give).toHaveBeenCalledExactlyOnceWith(player, ids);
      } else {
        expect(inventory.give).not.toHaveBeenCalled();
      }
      if (ids?.length === 0) {
        expect(feedback.alreadyCarried).toHaveBeenCalledExactlyOnceWith(player);
      } else {
        expect(feedback.alreadyCarried).not.toHaveBeenCalled();
      }
    }),
  );
});

it.each(TOOLBOX_GROUPS)("sets Take all availability for %s", async (group) => {
  const { menus, run } = fixture();
  menus.chooseGroup.mockResolvedValue(group);
  menus.chooseItem.mockResolvedValue(undefined);
  await run();
  expect(menus.chooseItem).toHaveBeenCalledExactlyOnceWith(
    player,
    group,
    defaultStock[group],
    group === "building",
  );
});

it("checks for pickups after the answer", async () => {
  const { run, inventory, menus, feedback, stacks } = fixture();
  menus.chooseItem.mockImplementation(async () => {
    expect(inventory.stacks).not.toHaveBeenCalled();
    stacks.push({ slot: 1, id: undo, amount: 1 });
    return undo;
  });
  await run();
  expect(inventory.give).not.toHaveBeenCalled();
  expect(feedback.alreadyCarried).toHaveBeenCalledWith(player);
});

it("stops silently if the player left during the menu", async () => {
  const { run, inventory, feedback } = fixture();
  inventory.stacks.mockReturnValue(undefined);
  await run();
  expect(inventory.give).not.toHaveBeenCalled();
  expect(feedback.alreadyCarried).not.toHaveBeenCalled();
});

it("routes Put away directly to clearing whole stacks and reporting their total", async () => {
  const { menus, run, inventory, feedback } = fixture();
  menus.chooseGroup.mockResolvedValue("putAway");
  inventory.stacks.mockReturnValue([
    { slot: 0, id: toolboxId, amount: 1 },
    { slot: 2, id: warpBlock, amount: 64 },
    { slot: 3, id: warpBlock, amount: 5 },
    { slot: 4, id: wand, amount: 1 },
  ]);
  await run();
  expect(menus.chooseItem).not.toHaveBeenCalled();
  expect(inventory.clear).toHaveBeenCalledExactlyOnceWith(player, [2, 3, 4]);
  expect(feedback.putAway).toHaveBeenCalledExactlyOnceWith(player, 70);
  expect(feedback.nothingToPutAway).not.toHaveBeenCalled();
});

it.each([false, true])(
  "reports nothing to put away with an extra toolbox present: %s",
  (extraBox) => {
    const { inventory, feedback, putAway } = fixture();
    inventory.stacks.mockReturnValue([
      { slot: 0, id: toolboxId, amount: 1 },
      ...(extraBox ? [{ slot: 2, id: toolboxId, amount: 1 }] : []),
    ]);
    putAway();
    if (extraBox) {
      expect(inventory.clear).toHaveBeenCalledExactlyOnceWith(player, [2]);
    } else {
      expect(inventory.clear).not.toHaveBeenCalled();
    }
    expect(feedback.nothingToPutAway).toHaveBeenCalledExactlyOnceWith(player);
    expect(feedback.putAway).not.toHaveBeenCalled();
  },
);

it("stops putting items away if the player left", () => {
  const { inventory, feedback, putAway } = fixture();
  inventory.stacks.mockReturnValue(undefined);
  putAway();
  expect(inventory.heldSlot).not.toHaveBeenCalled();
  expect(inventory.clear).not.toHaveBeenCalled();
  expect(feedback.putAway).not.toHaveBeenCalled();
  expect(feedback.nothingToPutAway).not.toHaveBeenCalled();
});
