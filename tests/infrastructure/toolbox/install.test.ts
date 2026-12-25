import { beforeEach, expect, it, vi } from "vitest";
import { stockOf } from "../../../src/domain/toolbox/stock";
import { installToolbox } from "../../../src/infrastructure/toolbox/install";
import {
  WARP_BLOCK_MENU_ENTRY,
  WARP_BLOCK_TYPE,
  WARP_TOOL_TYPE,
} from "../../../src/infrastructure/warp/identifiers";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { events } = fakeBedrock;

const onPlayerSpawn = events.signal("world.afterEvents.playerSpawn").subscribe;
const onPlayerGameModeChange = events.signal(
  "world.afterEvents.playerGameModeChange",
).subscribe;
const onEntityItemPickup = events.signal(
  "world.afterEvents.entityItemPickup",
).subscribe;
const onPlayerLeave = events.signal("world.afterEvents.playerLeave").subscribe;
const onItemUse = events.signal("world.beforeEvents.itemUse").subscribe;
const onPlayerInteractWithBlock = events.signal(
  "world.beforeEvents.playerInteractWithBlock",
).subscribe;
const onPlayerInteractWithEntity = events.signal(
  "world.beforeEvents.playerInteractWithEntity",
).subscribe;
const { system } = fakeBedrock;

const game = {
  button: vi.fn(),
  body: vi.fn(),
  show: vi.fn(),
  title: vi.fn(),
};
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule({
    GameMode: {
      Survival: "Survival",
      Adventure: "Adventure",
      Creative: "Creative",
      Spectator: "Spectator",
    },
    EquipmentSlot: { Offhand: "Offhand" },
  }),
);
vi.mock("@minecraft/server-ui", () => ({
  FormCancelationReason: { UserBusy: "UserBusy" },
  ActionFormData: class {
    title = game.title.mockReturnThis();
    body = game.body.mockReturnThis();
    button = game.button.mockReturnThis();
    show = game.show;
  },
}));

const stock = stockOf({
  vehicles: ["ride:suv"],
  building: ["build:wand", "build:undo", "build:glass", "build:paste"],
  warpTool: WARP_TOOL_TYPE,
  warpBlock: WARP_BLOCK_TYPE,
  equipment: ["ride:nav"],
});

beforeEach(() => {
  resetFakeBedrock();
  fakeBedrock.tick = 1;
  vi.resetAllMocks();
  system.run.mockImplementation((fn) => fn());

  installToolbox({
    stock,
    entries: {
      [WARP_BLOCK_TYPE]: WARP_BLOCK_MENU_ENTRY,
      "ride:nav": { textKey: "test.nav", iconPath: "textures/test/nav" },
    },
  });
});

type Stack = { typeId: string; amount: number };
type Contents = { slots: [number, Stack][]; offhand?: Stack };

const defaultContents: Contents = {
  slots: [
    [0, { typeId: "build:wand", amount: 1 }],
    [1, { typeId: "yasu_ride:toolbox", amount: 1 }],
    [8, { typeId: "yasu_ride:toolbox", amount: 1 }],
    [9, { typeId: "minecraft:stone", amount: 1 }],
    [35, { typeId: "build:undo", amount: 7 }],
  ],
  offhand: { typeId: "build:glass", amount: 5 },
};

function playerWithInventory(contents: Contents, riding = false) {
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
    getGameMode: vi.fn(() => "Survival"),
    selectedSlotIndex: 8,
    getComponent: (name: string) => components.get(name),
    dimension: { spawnItem, getEntities: vi.fn(() => []), getPlayers: vi.fn() },
    location: { x: 1, y: 2, z: 3 },
    onScreenDisplay: { setActionBar: vi.fn() },
  };
  fakeBedrock.world.getEntity.mockReturnValue(player);
  return { player, target, inventory, equippable, slots, spawnItem };
}

it("defers the filtered toolbox pickup check for other players", () => {
  expect(onEntityItemPickup).toHaveBeenCalledExactlyOnceWith(
    expect.any(Function),
    {
      itemFilter: { includeTypes: ["yasu_ride:toolbox"] },
    },
  );
  const { player, inventory } = playerWithInventory({ slots: [] });
  const picker = { ...player, id: "picker" };
  fakeBedrock.world.getEntity.mockReturnValueOnce(picker);
  picker.dimension.getPlayers.mockReturnValue([picker, player]);
  system.run.mockReset();
  onEntityItemPickup.mock.calls[0]?.[0]({ entity: picker });
  expect(system.run).toHaveBeenCalledTimes(1);
  expect(fakeBedrock.world.getEntity).not.toHaveBeenCalled();
  system.run.mock.calls[0]?.[0]();
  expect(fakeBedrock.world.getEntity).toHaveBeenNthCalledWith(1, picker.id);
  expect(inventory.addItem).toHaveBeenCalledExactlyOnceWith({
    typeId: "yasu_ride:toolbox",
    amount: 1,
  });
});

it("ignores toolbox pickups by mobs", () => {
  expect(onEntityItemPickup).toHaveBeenCalledTimes(1);
  onEntityItemPickup.mock.calls[0]?.[0]({
    entity: { typeId: "minecraft:zombie", id: "z" },
  });
  expect(system.run).not.toHaveBeenCalled();
});

it("installs without the pickup event", () => {
  expect(onEntityItemPickup).toHaveBeenCalledTimes(1);
  const { world } = fakeBedrock;
  const original = world.afterEvents;
  world.afterEvents = Object.create(original, {
    entityItemPickup: { value: undefined },
  });
  try {
    onEntityItemPickup.mockClear();
    expect(() => installToolbox({ stock, entries: {} })).not.toThrow();
    expect(onEntityItemPickup).not.toHaveBeenCalled();
    expect(onPlayerSpawn).toHaveBeenCalledTimes(2);
  } finally {
    world.afterEvents = original;
  }
});

function press(
  route: "air" | "block" | "entity",
  { riding = false, contents = defaultContents } = {},
) {
  const fixture = playerWithInventory(contents, riding);
  const { player, target } = fixture;
  const event = {
    source: player,
    player,
    target,
    isFirstEvent: true,
    itemStack: { typeId: "yasu_ride:toolbox" },
    cancel: false,
  };
  ({
    air: onItemUse,
    block: onPlayerInteractWithBlock,
    entity: onPlayerInteractWithEntity,
  })[route].mock.calls[0]?.[0](event);
  return { event, ...fixture };
}

it.each(["air", "block", "entity"] as const)(
  "opens on %s and drops overflow at the player's feet",
  async (route) => {
    game.show
      .mockResolvedValueOnce({ selection: 0 })
      .mockResolvedValueOnce({ selection: 0 });
    const { event, spawnItem, player } = press(route, {
      riding: route === "entity",
    });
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

it.each([
  [0, "yasu_ride.toolbox.vehicles"],
  [1, "yasu_ride.toolbox.building"],
  [2, "yasu_ride.toolbox.warp"],
  [3, "yasu_ride.toolbox.equipment"],
])(
  "shows the group buttons and opens group %i with title %s",
  async (selection, title) => {
    game.show
      .mockResolvedValueOnce({ selection })
      .mockResolvedValueOnce({ canceled: true });
    press("air");
    await vi.waitFor(() => expect(game.show).toHaveBeenCalledTimes(2));
    expect(game.button.mock.calls.slice(0, 5)).toStrictEqual([
      [{ translate: "yasu_ride.toolbox.vehicles" }, undefined],
      [{ translate: "yasu_ride.toolbox.building" }, undefined],
      [{ translate: "yasu_ride.toolbox.warp" }, undefined],
      [{ translate: "yasu_ride.toolbox.equipment" }, undefined],
      [{ translate: "yasu_ride.toolbox.put_away" }, undefined],
    ]);
    expect(game.title).toHaveBeenNthCalledWith(2, { translate: title });
  },
);

it("uses the supplied menu entry for an item", async () => {
  game.show
    .mockResolvedValueOnce({ selection: 3 })
    .mockResolvedValueOnce({ canceled: true });
  press("air");
  await vi.waitFor(() => expect(game.show).toHaveBeenCalledTimes(2));
  expect(game.button).toHaveBeenLastCalledWith(
    { translate: "test.nav" },
    "textures/test/nav",
  );
});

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

it("delivers Take all in menu order and drops overflow at the player's feet", async () => {
  game.show
    .mockResolvedValueOnce({ selection: 1 })
    .mockResolvedValueOnce({ selection: 0 });
  const { inventory, spawnItem, player } = press("air", {
    contents: { slots: [] },
  });
  inventory.addItem
    .mockReturnValueOnce(undefined)
    .mockReturnValueOnce(undefined);

  await vi.waitFor(() => expect(inventory.addItem).toHaveBeenCalledTimes(4));
  expect(inventory.addItem.mock.calls).toEqual([
    [{ typeId: "build:wand", amount: 1 }],
    [{ typeId: "build:undo", amount: 1 }],
    [{ typeId: "build:glass", amount: 1 }],
    [{ typeId: "build:paste", amount: 1 }],
  ]);
  expect(spawnItem.mock.calls).toEqual([
    [{ typeId: "build:glass", amount: 1 }, player.location],
    [{ typeId: "build:paste", amount: 1 }, player.location],
  ]);
  const [, , addGlass, addPaste] = inventory.addItem.mock.invocationCallOrder;
  const [dropGlass, dropPaste] = spawnItem.mock.invocationCallOrder;
  expect(addGlass).toBeLessThan(dropGlass ?? 0);
  expect(dropGlass).toBeLessThan(addPaste ?? 0);
  expect(addPaste).toBeLessThan(dropPaste ?? 0);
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
  onPlayerLeave.mock.calls[0]?.[0]({ playerId: player.id });
  press("air");
  expect(game.show).toHaveBeenCalledTimes(3);
});

function joiningPlayer(mode: string) {
  system.run.mockImplementation(() => {});
  let held: typeof toolbox | undefined;
  const addItem = vi.fn((item: typeof toolbox) => {
    const previous = held;
    held = item;
    return previous;
  });
  const player = {
    id: "p",
    typeId: "minecraft:player",
    isValid: true,
    getGameMode: vi.fn(() => mode),
    getComponent: (name: string) =>
      name === "minecraft:inventory"
        ? { container: { size: 1, getItem: () => held, addItem } }
        : undefined,
    location: { x: 1, y: 2, z: 3 },
    dimension: {
      spawnItem: vi.fn(),
      getEntities: vi.fn<() => unknown[]>(() => []),
    },
  };
  fakeBedrock.world.getEntity.mockReturnValue(player);
  return { player, addItem };
}

const toolbox = { typeId: "yasu_ride:toolbox", amount: 1 };

const otherItems: Contents["slots"] = [
  [0, { typeId: "ride:suv", amount: 1 }],
  [9, { typeId: "minecraft:stone", amount: 12 }],
];
const withToolboxes: Contents = {
  slots: [...otherItems, [8, toolbox], [35, toolbox]],
  offhand: toolbox,
};

it.each(["change", "join", "respawn"] as const)(
  "silently removes only carried toolboxes in Creative on %s",
  (trigger) => {
    system.run.mockImplementation(() => {});
    const { player, slots, equippable, inventory } =
      playerWithInventory(withToolboxes);
    player.getGameMode.mockReturnValue("Creative");
    if (trigger === "change") {
      onPlayerGameModeChange.mock.calls[0]?.[0]({
        player,
        fromGameMode: "Survival",
        toGameMode: "Creative",
      });
    } else {
      onPlayerSpawn.mock.calls[0]?.[0]({
        player,
        initialSpawn: trigger === "join",
      });
    }
    expect([...slots]).toEqual(withToolboxes.slots);
    expect(equippable.getEquipment("Offhand")).toEqual(toolbox);
    system.run.mock.calls[0]?.[0]();
    expect([...slots]).toEqual(otherItems);
    expect(equippable.getEquipment("Offhand")).toBeUndefined();
    expect(inventory.addItem).not.toHaveBeenCalled();
    expect(player.onScreenDisplay.setActionBar).not.toHaveBeenCalled();
  },
);

it.each([
  ["Spectator", withToolboxes],
  ["Creative", { slots: otherItems }],
] as const)(
  "leaves carried items alone when entering %s",
  (toGameMode, contents) => {
    const { player, inventory, equippable } = playerWithInventory(contents);
    player.getGameMode.mockReturnValue(toGameMode);
    onPlayerGameModeChange.mock.calls[0]?.[0]({
      player,
      fromGameMode: "Survival",
      toGameMode,
    });
    expect(player.getGameMode).toHaveBeenCalledOnce();
    expect(inventory.setItem).not.toHaveBeenCalled();
    expect(equippable.setEquipment).not.toHaveBeenCalled();
    expect(inventory.addItem).not.toHaveBeenCalled();
  },
);

it("checks inventory again when spawn and mode change both schedule a grant", () => {
  const { player, addItem } = joiningPlayer("Survival");
  onPlayerSpawn.mock.calls[0]?.[0]({ player, initialSpawn: true });
  onPlayerGameModeChange.mock.calls[0]?.[0]({
    player,
    fromGameMode: "Creative",
    toGameMode: "Survival",
  });
  expect(system.run).toHaveBeenCalledTimes(2);
  for (const [run] of system.run.mock.calls) run();
  expect(addItem).toHaveBeenCalledExactlyOnceWith(toolbox);
});

it("skips a pending Survival grant if the player is now in Creative", () => {
  const { player, addItem } = joiningPlayer("Creative");
  onPlayerGameModeChange.mock.calls[0]?.[0]({
    player,
    fromGameMode: "Adventure",
    toGameMode: "Survival",
  });
  system.run.mock.calls[0]?.[0]();
  expect(player.getGameMode).toHaveBeenCalledOnce();
  expect(addItem).not.toHaveBeenCalled();
});

it.each([true, false])(
  "drops a toolbox once at a full inventory on spawn (initialSpawn=%s)",
  (initialSpawn) => {
    const { player, addItem } = joiningPlayer("Survival");
    addItem.mockImplementation((item) => item);
    onPlayerSpawn.mock.calls[0]?.[0]({ player, initialSpawn });
    expect(player.getGameMode).not.toHaveBeenCalled();
    system.run.mock.calls[0]?.[0]();
    expect(player.dimension.spawnItem).toHaveBeenCalledExactlyOnceWith(
      toolbox,
      player.location,
    );
    player.dimension.getEntities.mockReturnValue([
      { getComponent: () => ({ itemStack: toolbox }) },
    ]);
    onPlayerGameModeChange.mock.calls[0]?.[0]({
      player,
      fromGameMode: "Creative",
      toGameMode: "Adventure",
    });
    player.getGameMode.mockReturnValue("Adventure");
    system.run.mock.calls[1]?.[0]();
    expect(addItem).toHaveBeenCalledExactlyOnceWith(toolbox);
    expect(player.dimension.spawnItem).toHaveBeenCalledTimes(1);
  },
);

it.each([
  ["Creative", "Survival", 1],
  ["Spectator", "Adventure", 1],
  ["Survival", "Creative", 0],
  ["Adventure", "Spectator", 0],
] as const)(
  "checks the current mode after %s to %s",
  (fromGameMode, toGameMode, count) => {
    const { player, addItem } = joiningPlayer(fromGameMode);
    onPlayerGameModeChange.mock.calls[0]?.[0]({
      player,
      fromGameMode,
      toGameMode,
    });
    expect(player.getGameMode).not.toHaveBeenCalled();
    player.getGameMode.mockReturnValue(toGameMode);
    system.run.mock.calls[0]?.[0]();
    expect(player.getGameMode).toHaveBeenCalledOnce();
    expect(addItem).toHaveBeenCalledTimes(count);
    if (count) expect(addItem).toHaveBeenCalledWith(toolbox);
  },
);

it("skips a player who leaves before the scheduled grant", () => {
  const { player, addItem } = joiningPlayer("Survival");
  onPlayerSpawn.mock.calls[0]?.[0]({ player, initialSpawn: true });
  fakeBedrock.world.getEntity.mockReturnValue(undefined);
  system.run.mock.calls[0]?.[0]();
  expect(fakeBedrock.world.getEntity).toHaveBeenCalledWith(player.id);
  expect(addItem).not.toHaveBeenCalled();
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
  const { player } = press("air", {
    contents: {
      slots: [
        [1, { typeId: "yasu_ride:toolbox", amount: 1 }],
        [8, { typeId: "yasu_ride:toolbox", amount: 1 }],
      ],
    },
  });
  await vi.waitFor(() =>
    expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledExactlyOnceWith(
      { translate: "yasu_ride.toolbox.nothing_to_put_away" },
    ),
  );
});
