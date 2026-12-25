import type {
  BlockCustomComponent,
  CustomComponentParameters,
  ItemUseBeforeEvent,
  PlayerBreakBlockAfterEvent,
  PlayerInteractWithBlockBeforeEvent,
  PlayerPlaceBlockAfterEvent,
} from "@minecraft/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OpenWarpList } from "../../../src/application/warp/openWarpList";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { WARP_SPEC } from "../../../src/domain/warp/spec";
import { FormGuard } from "../../../src/infrastructure/shared/forms/formGuard";
import { registerFormItem } from "../../../src/infrastructure/shared/forms/formItem";
import { BedrockWarpMenus } from "../../../src/infrastructure/warp/bedrock/bedrockWarpMenus";
import { BedrockWarpPlayers } from "../../../src/infrastructure/warp/bedrock/bedrockWarpPlayers";
import { BedrockWarpWorld } from "../../../src/infrastructure/warp/bedrock/bedrockWarpWorld";
import { SystemWarpTicks } from "../../../src/infrastructure/warp/bedrock/systemWarpTicks";
import { registerWarpBlockInteract } from "../../../src/infrastructure/warp/handlers/blockInteract";
import { registerWarpPlacement } from "../../../src/infrastructure/warp/handlers/placement";
import { registerWarpRemoval } from "../../../src/infrastructure/warp/handlers/removal";
import {
  WARP_BLOCK_COMPONENT,
  WARP_BLOCK_TYPE,
  WARP_TOOL_TYPE,
} from "../../../src/infrastructure/warp/identifiers";
import { installWarp } from "../../../src/infrastructure/warp/install";
import { DynamicPropertyWarpRegistryStore } from "../../../src/infrastructure/warp/persistence/dynamicPropertyWarpRegistryStore";
import { point } from "../../application/warp/fakes";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { events } = fakeBedrock;

const onPlayerPlaceBlock = events.signal(
  "world.afterEvents.playerPlaceBlock",
).subscribe;
const afterPlayerBreakBlock = events.signal(
  "world.afterEvents.playerBreakBlock",
).subscribe;
const onStartup = events.signal("system.beforeEvents.startup").subscribe;
const onItemUse = events.signal("world.beforeEvents.itemUse").subscribe;
const onPlayerInteractWithBlock = events.signal(
  "world.beforeEvents.playerInteractWithBlock",
).subscribe;
const onEntityHitBlock = events.signal(
  "world.afterEvents.entityHitBlock",
).subscribe;
const beforePlayerBreakBlock = events.signal(
  "world.beforeEvents.playerBreakBlock",
).subscribe;
const onPlayerLeave = events.signal("world.afterEvents.playerLeave").subscribe;
const { system } = fakeBedrock;

vi.mock("@minecraft/server-ui", () => ({
  ModalFormData: vi.fn(),
  ActionFormData: vi.fn(),
  FormCancelationReason: { UserBusy: "UserBusy" },
}));

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => {
  resetFakeBedrock();
  vi.resetAllMocks();
});
const flush = async () => {
  for (let n = 0; n < 5; n++) await Promise.resolve();
};
function fixture() {
  const addItem = vi.fn();
  const dimension = { id: "minecraft:overworld", spawnItem: vi.fn() };
  const player = {
    id: "player",
    isValid: true,
    isSneaking: false,
    dimension,
    location: { x: 1, y: 2, z: 3 },
    getGameMode: vi.fn(() => "Survival"),
    getComponent: vi.fn(() => ({ container: { addItem } })),
  };
  const block = {
    isValid: true,
    typeId: WARP_BLOCK_TYPE,
    dimension,
    location: { x: 4, y: 5, z: 6 },
    setType: vi.fn(),
  };
  return {
    player,
    block,
    dimension,
    addItem,
    guard: new FormGuard({
      label: "Warp",
      pressWindow: WARP_SPEC.pressDebounceTicks,
    }),
  };
}

it("filters placement and rolls back a full registry with inventory overflow", async () => {
  const f = fixture();
  const registration = { run: vi.fn().mockResolvedValue("full") };
  registerWarpPlacement(registration, f.guard);
  const callback = onPlayerPlaceBlock.mock.calls[0]?.[0] as (
    ev: PlayerPlaceBlockAfterEvent,
  ) => void;
  callback({
    player: f.player,
    block: { ...f.block, typeId: "minecraft:stone" },
  } as unknown as PlayerPlaceBlockAfterEvent);
  expect(registration.run).not.toHaveBeenCalled();
  const leftover = { typeId: WARP_BLOCK_TYPE, amount: 1 };
  f.addItem.mockReturnValue(leftover);
  callback({
    player: f.player,
    block: f.block,
  } as unknown as PlayerPlaceBlockAfterEvent);
  await flush();
  expect(registration.run).toHaveBeenCalledWith({
    playerId: "player",
    dimension: f.dimension.id,
    cell: f.block.location,
  });
  expect(f.block.setType).toHaveBeenCalledExactlyOnceWith("minecraft:air");
  expect(f.addItem).toHaveBeenCalledWith(expect.objectContaining(leftover));
  expect(f.dimension.spawnItem).toHaveBeenCalledWith(
    leftover,
    f.player.location,
  );
});

it.each([
  ["registered", "Survival", false, false],
  ["registered", "Creative", false, false],
  ["full", "Survival", true, true],
  ["full", "Creative", true, false],
  ["unavailable", "Survival", true, true],
  ["unavailable", "Creative", true, false],
] as const)(
  "handles %s placement in %s",
  async (result, mode, remove, refund) => {
    const f = fixture();
    f.player.getGameMode.mockReturnValue(mode);
    registerWarpPlacement({ run: vi.fn().mockResolvedValue(result) }, f.guard);
    onPlayerPlaceBlock.mock.calls[0]?.[0]({ player: f.player, block: f.block });
    await flush();
    if (remove)
      expect(f.block.setType).toHaveBeenCalledExactlyOnceWith("minecraft:air");
    else expect(f.block.setType).not.toHaveBeenCalled();
    if (refund)
      expect(f.addItem).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ typeId: WARP_BLOCK_TYPE, amount: 1 }),
      );
    else expect(f.addItem).not.toHaveBeenCalled();
    expect(f.dimension.spawnItem).not.toHaveBeenCalled();
  },
);

it.each(["full", "unavailable"])(
  "leaves invalid or replaced blocks alone after %s",
  async (result) => {
    const run = vi.fn().mockResolvedValue(result);
    registerWarpPlacement({ run }, fixture().guard);
    for (const state of ["invalid", "replaced"]) {
      const f = fixture();
      onPlayerPlaceBlock.mock.calls[0]?.[0]({
        player: f.player,
        block: f.block,
      });
      if (state === "invalid") f.block.isValid = false;
      else f.block.typeId = "minecraft:stone";
      await flush();
      expect(f.block.setType).not.toHaveBeenCalled();
      expect(f.addItem).not.toHaveBeenCalled();
      expect(f.dimension.spawnItem).not.toHaveBeenCalled();
    }
    expect(run).toHaveBeenCalledTimes(2);
  },
);

it("filters removal using the broken permutation rather than the remaining block", () => {
  const f = fixture();
  const removal = { run: vi.fn() };
  registerWarpRemoval(removal);
  const callback = afterPlayerBreakBlock.mock.calls[0]?.[0] as (
    ev: PlayerBreakBlockAfterEvent,
  ) => void;
  for (const typeId of ["minecraft:stone", WARP_BLOCK_TYPE])
    callback({
      block: { ...f.block, typeId: "minecraft:air" },
      dimension: f.dimension,
      brokenBlockPermutation: { type: { id: typeId } },
    } as unknown as PlayerBreakBlockAfterEvent);
  expect(removal.run).toHaveBeenCalledExactlyOnceWith({
    dimension: f.dimension.id,
    cell: f.block.location,
  });
});

function interactions(f: ReturnType<typeof fixture>, settled = true) {
  const taps = { run: vi.fn().mockResolvedValue(settled) };
  const list = { run: vi.fn().mockResolvedValue(undefined) };
  registerWarpBlockInteract(taps, list, f.guard);
  const registry = { registerCustomComponent: vi.fn() };
  onStartup.mock.calls[0]?.[0]({ blockComponentRegistry: registry });
  expect(registry.registerCustomComponent).toHaveBeenCalledWith(
    WARP_BLOCK_COMPONENT,
    expect.any(Object),
  );
  const component = registry.registerCustomComponent.mock
    .calls[0]?.[1] as BlockCustomComponent;
  const tap = () =>
    component.onPlayerInteract?.(
      {
        player: f.player,
        block: f.block,
        dimension: f.dimension,
      } as unknown as Parameters<
        NonNullable<BlockCustomComponent["onPlayerInteract"]>
      >[0],
      {} as CustomComponentParameters,
    );
  return { taps, list, tap };
}

it("counts one tap per player per tick and opens the list once the taps settle", async () => {
  const f = fixture();
  f.player.isSneaking = true;
  const i = interactions(f);
  fakeBedrock.tick = 7;
  i.tap();
  i.tap();
  expect(system.run).toHaveBeenCalledOnce();
  expect(i.taps.run).not.toHaveBeenCalled();
  system.run.mock.calls[0]?.[0]();
  await flush();
  expect(i.taps.run).toHaveBeenCalledExactlyOnceWith({
    playerId: "player",
    dimension: f.dimension.id,
    cell: f.block.location,
    now: 7,
  });
  expect(i.list.run).toHaveBeenCalledExactlyOnceWith("player");
  fakeBedrock.tick = 8;
  i.tap();
  expect(system.run).toHaveBeenCalledTimes(2);
});

it("does not open the list for a tap that broke the block or was followed by another", async () => {
  const f = fixture();
  const i = interactions(f, false);
  i.tap();
  system.run.mock.calls[0]?.[0]();
  await flush();
  expect(i.list.run).not.toHaveBeenCalled();
});

it("counts taps but skips the list while a warp form is open", async () => {
  const f = fixture();
  const i = interactions(f);
  f.guard.hold(asPlayerId(f.player.id), 0);
  fakeBedrock.tick = 100;
  i.tap();
  system.run.mock.calls[0]?.[0]();
  await flush();
  expect(i.taps.run).toHaveBeenCalledOnce();
  expect(i.list.run).not.toHaveBeenCalled();
});

it("logs a failed tap instead of throwing", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const f = fixture();
  const i = interactions(f);
  i.taps.run.mockRejectedValue(Error("setType failed"));
  i.tap();
  system.run.mock.calls[0]?.[0]();
  await flush();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("setType failed"));
  expect(i.list.run).not.toHaveBeenCalled();
  warn.mockRestore();
});

it("cancels tool air and block actions, defers forms, and coalesces both event paths", async () => {
  const f = fixture();
  const list = { run: vi.fn().mockResolvedValue(undefined) };
  registerFormItem({ typeId: WARP_TOOL_TYPE, guard: f.guard, open: list.run });
  const use = onItemUse.mock.calls[0]?.[0] as (ev: ItemUseBeforeEvent) => void;
  const interact = onPlayerInteractWithBlock.mock.calls[0]?.[0] as (
    ev: PlayerInteractWithBlockBeforeEvent,
  ) => void;
  const air = {
    source: f.player,
    itemStack: { typeId: WARP_TOOL_TYPE },
    cancel: false,
  } as unknown as ItemUseBeforeEvent;
  const block = {
    player: f.player,
    itemStack: { typeId: WARP_TOOL_TYPE },
    isFirstEvent: true,
    cancel: false,
  } as unknown as PlayerInteractWithBlockBeforeEvent;
  use(air);
  interact(block);
  expect(air.cancel).toBe(true);
  expect(block.cancel).toBe(true);
  expect(list.run).not.toHaveBeenCalled();
  expect(system.run).toHaveBeenCalledOnce();
  system.run.mock.calls[0]?.[0]();
  await flush();
  expect(list.run).toHaveBeenCalledExactlyOnceWith("player");
  fakeBedrock.tick = 100;
  interact(block);
  system.run.mock.calls[1]?.[0]();
  await flush();
  expect(list.run).toHaveBeenCalledTimes(2);
});

it("ignores other items, held tool repeats, and busy players on the tool path", () => {
  const f = fixture();
  const list = { run: vi.fn().mockResolvedValue(undefined) };
  registerFormItem({ typeId: WARP_TOOL_TYPE, guard: f.guard, open: list.run });
  onItemUse.mock.calls[0]?.[0]({
    source: f.player,
    itemStack: { typeId: "minecraft:stick" },
    cancel: false,
  });
  onPlayerInteractWithBlock.mock.calls[0]?.[0]({
    player: f.player,
    itemStack: { typeId: WARP_TOOL_TYPE },
    isFirstEvent: false,
  });
  f.guard.hold(asPlayerId(f.player.id), 0);
  const ev = {
    source: f.player,
    itemStack: { typeId: WARP_TOOL_TYPE },
    cancel: false,
  };
  onItemUse.mock.calls[0]?.[0](ev);
  expect(ev.cancel).toBe(true);
  expect(system.run).not.toHaveBeenCalled();
  expect(list.run).not.toHaveBeenCalled();
});

it("catches placement rejection and releases the form lock", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const f = fixture();
  registerWarpPlacement(
    { run: vi.fn().mockRejectedValue(Error("save failed")) },
    f.guard,
  );
  onPlayerPlaceBlock.mock.calls[0]?.[0]({ player: f.player, block: f.block });
  await flush();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("save failed"));
  expect(f.guard.tryOpen(asPlayerId(f.player.id), 100)).toBe(true);
  warn.mockRestore();
});

it("installs all warp subscriptions without reading storage during startup", () => {
  installWarp();
  for (const subscribe of [
    onEntityHitBlock,
    beforePlayerBreakBlock,
    onPlayerPlaceBlock,
    afterPlayerBreakBlock,
    onStartup,
    onItemUse,
    onPlayerInteractWithBlock,
    onPlayerLeave,
  ])
    expect(subscribe).toHaveBeenCalledOnce();
  expect(fakeBedrock.world.getDynamicProperty).not.toHaveBeenCalled();
});

it("installs the Warp Tool with list opening, a failure label, and a press window", async () => {
  const { player } = fixture();
  const run = vi
    .spyOn(OpenWarpList.prototype, "run")
    .mockRejectedValue(Error("boom"));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    installWarp();
    const use = onItemUse.mock.calls[0]?.[0] as (
      ev: ItemUseBeforeEvent,
    ) => void;
    const press = () =>
      use({
        source: player,
        itemStack: { typeId: WARP_TOOL_TYPE },
        cancel: false,
      } as unknown as ItemUseBeforeEvent);

    press();
    expect(system.run).toHaveBeenCalledOnce();
    system.run.mock.calls[0]?.[0]();
    await flush();
    expect(run).toHaveBeenCalledExactlyOnceWith("player");
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("Warp flow failed: Error: boom"),
    );

    fakeBedrock.tick = WARP_SPEC.pressDebounceTicks - 1;
    press();
    expect(system.run).toHaveBeenCalledOnce();
    expect(run).toHaveBeenCalledOnce();

    fakeBedrock.tick = WARP_SPEC.pressDebounceTicks;
    press();
    expect(system.run).toHaveBeenCalledTimes(2);
    system.run.mock.calls[1]?.[0]();
    await flush();
    expect(run).toHaveBeenCalledTimes(2);
  } finally {
    run.mockRestore();
    warn.mockRestore();
  }
});

it("skips a deferred tool flow after the player leaves and releases the lock", async () => {
  const f = fixture();
  const list = { run: vi.fn().mockResolvedValue(undefined) };
  registerFormItem({ typeId: WARP_TOOL_TYPE, guard: f.guard, open: list.run });
  onItemUse.mock.calls[0]?.[0]({
    source: f.player,
    itemStack: { typeId: WARP_TOOL_TYPE },
  });
  f.player.isValid = false;
  system.run.mock.calls[0]?.[0]();
  await flush();
  expect(list.run).not.toHaveBeenCalled();
  expect(f.guard.tryOpen(asPlayerId(f.player.id), 100)).toBe(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function installUnloadedWarps() {
  const { player } = fixture();
  const first = point(0);
  const second = point(1);
  vi.spyOn(DynamicPropertyWarpRegistryStore.prototype, "load").mockReturnValue({
    points: [first, second],
  });
  vi.spyOn(BedrockWarpPlayers.prototype, "locationOf").mockReturnValue({
    dimension: first.dimension,
    position: player.location,
  });
  const choose = vi
    .spyOn(BedrockWarpMenus.prototype, "chooseWarp")
    .mockResolvedValueOnce({ kind: "warp", id: first.id })
    .mockResolvedValueOnce({ kind: "warp", id: second.id });
  vi.spyOn(BedrockWarpWorld.prototype, "presence").mockReturnValue("unloaded");
  vi.spyOn(BedrockWarpWorld.prototype, "isStandable").mockReturnValue(false);
  const teleport = vi
    .spyOn(BedrockWarpWorld.prototype, "teleport")
    .mockReturnValue(true);
  const wait = vi
    .spyOn(SystemWarpTicks.prototype, "wait")
    .mockImplementation(() => new Promise<void>(() => {}));
  system.run.mockImplementation((callback) => callback());
  installWarp();
  const press = async () => {
    onItemUse.mock.calls[0]?.[0]({
      source: player,
      itemStack: { typeId: WARP_TOOL_TYPE },
    });
    await flush();
  };
  return { press, choose, teleport, wait, first, second };
}

it("reopens the Warp Tool and teleports again while the first arrival check is pending", async () => {
  const { press, choose, teleport, wait, first, second } =
    installUnloadedWarps();
  await press();
  expect(teleport).toHaveBeenCalledExactlyOnceWith("player", first.dimension, {
    ...first.cell,
    y: first.cell.y + 1,
  });
  expect(wait).toHaveBeenCalledOnce();

  fakeBedrock.tick = WARP_SPEC.pressDebounceTicks + 1;
  await press();
  expect(choose).toHaveBeenCalledTimes(2);
  expect(teleport).toHaveBeenNthCalledWith(2, "player", second.dimension, {
    ...second.cell,
    y: second.cell.y + 1,
  });
});

it("logs a warp failure during the arrival check", async () => {
  const { press, wait } = installUnloadedWarps();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  wait.mockRejectedValueOnce(Error("arrival failed"));
  await press();
  expect(warn).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining("Warp flow failed: Error: arrival failed"),
  );
});
