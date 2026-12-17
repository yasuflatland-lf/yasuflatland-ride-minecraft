import { beforeEach, expect, it, vi } from "vitest";
import { installToolbox } from "../../../src/infrastructure/toolbox/install";
import { toolboxStock } from "../../../src/infrastructure/toolbox/stock";

const game = vi.hoisted(() => ({
  air: vi.fn(),
  block: vi.fn(),
  entity: vi.fn(),
  leave: vi.fn(),
  getEntity: vi.fn(),
  button: vi.fn(),
  body: vi.fn(),
  show: vi.fn(),
  title: vi.fn(),
}));
vi.mock("@minecraft/server", () => ({
  world: {
    getEntity: game.getEntity,
    beforeEvents: {
      itemUse: { subscribe: game.air },
      playerInteractWithBlock: { subscribe: game.block },
      playerInteractWithEntity: { subscribe: game.entity },
    },
    afterEvents: { playerLeave: { subscribe: game.leave } },
  },
  system: { currentTick: 1, run: (fn: () => void) => fn() },
  EquipmentSlot: { Offhand: "Offhand" },
  ItemStack: class {
    constructor(
      readonly typeId: string,
      readonly amount: number,
    ) {}
  },
}));
vi.mock("@minecraft/server-ui", () => ({
  FormCancelationReason: { UserBusy: "UserBusy" },
  ActionFormData: class {
    title = game.title.mockReturnThis();
    body = game.body.mockReturnThis();
    button = game.button.mockReturnThis();
    show = game.show;
  },
}));

const stock = toolboxStock({
  vehicles: ["ride:suv"],
  building: ["build:wand", "build:undo", "build:glass", "build:paste"],
  warpTool: "yasu_build:warp_tool",
  warpBlock: "yasu_build:warp_block",
  equipment: ["ride:nav"],
});

beforeEach(() => {
  vi.resetAllMocks();
  installToolbox({ stock });
});

type Stack = { typeId: string; amount: number };

function press(
  route: "air" | "block" | "entity",
  riding = false,
  contents: { slots: [number, Stack][]; offhand?: Stack } = {
    slots: [
      [0, { typeId: "build:wand", amount: 1 }],
      [1, { typeId: "yasu_ride:toolbox", amount: 1 }],
      [8, { typeId: "yasu_ride:toolbox", amount: 1 }],
      [9, { typeId: "minecraft:stone", amount: 1 }],
      [35, { typeId: "build:undo", amount: 7 }],
    ],
    offhand: { typeId: "build:glass", amount: 5 },
  },
) {
  const target = { id: "vehicle" };
  const slots = new Map(contents.slots);
  const inventory = {
    size: 36,
    getItem: (slot: number) => slots.get(slot),
    setItem: vi.fn((slot: number) => slots.delete(slot)),
    addItem: vi.fn((item) => item),
  };
  let offhand = contents.offhand;
  const equippable = {
    getEquipment: vi.fn((slot: string) =>
      slot === "Offhand" ? offhand : undefined,
    ),
    setEquipment: vi.fn((slot: string) => {
      if (slot === "Offhand") offhand = undefined;
    }),
  };
  const spawnItem = vi.fn();
  const components = new Map<string, unknown>([
    ["minecraft:inventory", { container: inventory }],
    ["minecraft:equippable", equippable],
    ["minecraft:riding", riding ? { entityRidingOn: target } : undefined],
  ]);
  const player = {
    isValid: true,
    id: "p",
    typeId: "minecraft:player",
    selectedSlotIndex: 8,
    getComponent: (name: string) => components.get(name),
    dimension: { spawnItem },
    location: { x: 1, y: 2, z: 3 },
    onScreenDisplay: { setActionBar: vi.fn() },
  };
  game.getEntity.mockReturnValue(player);
  const event = {
    source: player,
    player,
    target,
    isFirstEvent: true,
    itemStack: { typeId: "yasu_ride:toolbox" },
    cancel: false,
  };
  game[route].mock.calls[0]?.[0](event);
  return { event, player, inventory, equippable, slots, spawnItem };
}

it.each(["air", "block", "entity"] as const)(
  "opens on %s and drops overflow at the player's feet",
  async (route) => {
    game.show
      .mockResolvedValueOnce({ selection: 0 })
      .mockResolvedValueOnce({ selection: 0 });
    const { event, spawnItem, player } = press(route, route === "entity");
    expect(event.cancel).toBe(true);
    await vi.waitFor(() =>
      expect(spawnItem).toHaveBeenCalledExactlyOnceWith(
        { typeId: "ride:suv", amount: 1 },
        player.location,
      ),
    );
    expect(game.title).toHaveBeenNthCalledWith(1, {
      translate: "item.yasu_ride:toolbox.name",
    });
    expect(game.body).toHaveBeenCalledWith({
      translate: "yasu_ride.toolbox.fleet_limits",
    });
    expect(game.button).toHaveBeenNthCalledWith(
      6,
      { translate: "item.ride:suv.name" },
      "textures/items/ride/suv",
    );
  },
);

it("leaves entity presses alone on foot", () => {
  expect(press("entity").event.cancel).toBe(false);
  expect(game.show).not.toHaveBeenCalled();
});

it("skips hotbar, last slot and offhand items when taking all", async () => {
  game.show
    .mockResolvedValueOnce({ selection: 1 })
    .mockResolvedValueOnce({ selection: 0 });
  const { inventory } = press("air");
  await vi.waitFor(() =>
    expect(inventory.addItem).toHaveBeenCalledExactlyOnceWith({
      typeId: "build:paste",
      amount: 1,
    }),
  );
  expect(game.button).toHaveBeenNthCalledWith(
    6,
    { translate: "yasu_ride.toolbox.take_all" },
    undefined,
  );
  expect(game.body).not.toHaveBeenCalled();
});

it("uses the Warp Block top and tile translation", async () => {
  game.show
    .mockResolvedValueOnce({ selection: 2 })
    .mockResolvedValueOnce({ selection: 1 });
  const { inventory } = press("block");
  await vi.waitFor(() =>
    expect(inventory.addItem).toHaveBeenCalledWith({
      typeId: "yasu_build:warp_block",
      amount: 1,
    }),
  );
  expect(game.button).toHaveBeenNthCalledWith(
    7,
    { translate: "tile.yasu_build:warp_block.name" },
    "textures/blocks/yasu_build/warp_block_top",
  );
});

it("reports a duplicate and clears the press window on leave", async () => {
  game.show
    .mockResolvedValueOnce({ selection: 1 })
    .mockResolvedValueOnce({ selection: 1 })
    .mockResolvedValue({ canceled: true });
  const { player, inventory } = press("air");
  await vi.waitFor(() =>
    expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledWith({
      translate: "yasu_ride.toolbox.already_carried",
    }),
  );
  expect(inventory.addItem).not.toHaveBeenCalled();
  press("air");
  expect(game.show).toHaveBeenCalledTimes(2);
  game.leave.mock.calls[0]?.[0]({ playerId: player.id });
  press("air");
  expect(game.show).toHaveBeenCalledTimes(3);
});

it("puts away the offhand and inventory stock while keeping the held toolbox", async () => {
  game.show.mockResolvedValueOnce({ selection: 4 });
  const { player, equippable, slots } = press("air");
  await vi.waitFor(() =>
    expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledExactlyOnceWith(
      {
        translate: "yasu_ride.toolbox.put_away_count",
        with: ["13"],
      },
    ),
  );
  expect(game.show).toHaveBeenCalledTimes(1);
  expect(game.button).toHaveBeenCalledTimes(5);
  expect(game.button).toHaveBeenLastCalledWith(
    { translate: "yasu_ride.toolbox.put_away" },
    undefined,
  );
  expect(equippable.getEquipment).toHaveBeenCalledExactlyOnceWith("Offhand");
  expect(equippable.setEquipment).toHaveBeenCalledExactlyOnceWith("Offhand");
  expect(equippable.getEquipment("Offhand")).toBeUndefined();
  expect([...slots]).toEqual([
    [8, { typeId: "yasu_ride:toolbox", amount: 1 }],
    [9, { typeId: "minecraft:stone", amount: 1 }],
  ]);
});

it("reports nothing to put away when carrying no stock", async () => {
  game.show.mockResolvedValueOnce({ selection: 4 });
  const { player } = press("air", false, {
    slots: [
      [1, { typeId: "yasu_ride:toolbox", amount: 1 }],
      [8, { typeId: "yasu_ride:toolbox", amount: 1 }],
    ],
  });
  await vi.waitFor(() =>
    expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledExactlyOnceWith(
      { translate: "yasu_ride.toolbox.nothing_to_put_away" },
    ),
  );
});
