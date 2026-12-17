import { expect, it, vi } from "vitest";
import {
  OpenToolbox,
  type ToolboxInventory,
  type ToolboxMenus,
} from "../../../src/application/toolbox/openToolbox";
import { asPlayerId } from "../../../src/domain/shared/ids";
import {
  defineStock,
  TOOLBOX_GROUPS,
  type ToolItemId,
} from "../../../src/domain/toolbox/stock";

const player = asPlayerId("player");
const wand = "wand" as ToolItemId;
const undo = "undo" as ToolItemId;
const glass = "glass" as ToolItemId;
const ride = "ride" as ToolItemId;
const stock = defineStock({
  vehicles: [{ id: ride, supply: "each" }],
  building: [
    { id: wand, supply: "single" },
    { id: undo, supply: "single" },
    { id: glass, supply: "single" },
  ],
  warp: [{ id: "warp" as ToolItemId, supply: "single" }],
  equipment: [{ id: "nav" as ToolItemId, supply: "single" }],
});

function fixture() {
  const menus = {
    chooseGroup: vi
      .fn<ToolboxMenus["chooseGroup"]>()
      .mockResolvedValue("building"),
    chooseItem: vi.fn<ToolboxMenus["chooseItem"]>().mockResolvedValue("all"),
  };
  const carried = new Set<string>();
  const inventory = {
    carried: vi.fn<ToolboxInventory["carried"]>(() => carried),
    give: vi.fn(),
  };
  const feedback = { alreadyCarried: vi.fn() };
  const flow = new OpenToolbox(stock, menus, inventory, feedback);
  return { menus, carried, inventory, feedback, run: () => flow.run(player) };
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
    expect(inventory.carried).not.toHaveBeenCalled();
    expect(inventory.give).not.toHaveBeenCalled();
    expect(feedback.alreadyCarried).not.toHaveBeenCalled();
  },
);

it("gives just the selected tool", async () => {
  const { menus, run, inventory } = fixture();
  menus.chooseItem.mockResolvedValue(undo);
  await run();
  expect(inventory.give).toHaveBeenCalledExactlyOnceWith(player, [undo]);
});

it.each(TOOLBOX_GROUPS)("sets Take all availability for %s", async (group) => {
  const { menus, run } = fixture();
  menus.chooseGroup.mockResolvedValue(group);
  menus.chooseItem.mockResolvedValue(undefined);
  await run();
  expect(menus.chooseItem).toHaveBeenCalledExactlyOnceWith(
    player,
    group,
    stock[group],
    group === "building",
  );
});

it("gives another copy of a carried vehicle item", async () => {
  const { menus, run, inventory, carried } = fixture();
  menus.chooseGroup.mockResolvedValue("vehicles");
  menus.chooseItem.mockResolvedValue(ride);
  carried.add(ride);
  await run();
  expect(inventory.give).toHaveBeenCalledWith(player, [ride]);
});

it("delivers every building tool in menu order with Take all when none are carried", async () => {
  const { run, inventory } = fixture();
  await run();
  expect(inventory.give).toHaveBeenCalledExactlyOnceWith(player, [
    wand,
    undo,
    glass,
  ]);
});

it("takes only missing tools with Take all", async () => {
  const { run, inventory, carried } = fixture();
  carried.add(wand);
  carried.add(glass);
  await run();
  expect(inventory.give).toHaveBeenCalledWith(player, [undo]);
});

it("reports when all tools are carried", async () => {
  const { run, inventory, feedback, carried } = fixture();
  carried.add(wand);
  carried.add(undo);
  carried.add(glass);
  await run();
  expect(inventory.give).not.toHaveBeenCalled();
  expect(feedback.alreadyCarried).toHaveBeenCalledWith(player);
});

it("checks for pickups after the answer", async () => {
  const { run, inventory, menus, feedback, carried } = fixture();
  menus.chooseItem.mockImplementation(async () => {
    expect(inventory.carried).not.toHaveBeenCalled();
    carried.add(undo);
    return undo;
  });
  await run();
  expect(inventory.give).not.toHaveBeenCalled();
  expect(feedback.alreadyCarried).toHaveBeenCalledWith(player);
});

it("stops silently if the player left during the menu", async () => {
  const { run, inventory, feedback } = fixture();
  inventory.carried.mockReturnValue(undefined);
  await run();
  expect(inventory.give).not.toHaveBeenCalled();
  expect(feedback.alreadyCarried).not.toHaveBeenCalled();
});
