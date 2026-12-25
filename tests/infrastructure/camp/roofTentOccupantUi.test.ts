import { Player } from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import { EnterRoofTent } from "../../../src/application/camp/enterRoofTent";
import { LeaveRoofTent } from "../../../src/application/camp/leaveRoofTent";
import { OpenRoofTentMenu } from "../../../src/application/camp/openRoofTentMenu";
import { RoofTentEntry } from "../../../src/application/camp/roofTentEntry";
import { RoofTentMenu } from "../../../src/application/camp/roofTentMenu";
import type { SleepInRoofTent } from "../../../src/application/camp/sleepInRoofTent";
import { WatchRoofTentOccupants } from "../../../src/application/camp/watchRoofTentOccupants";
import { asRoofTentId, type RoofTentId } from "../../../src/domain/camp/ids";
import {
  canSeeEntryHint,
  canStandAtFoot,
  entranceWorld,
} from "../../../src/domain/camp/roofTent/access";
import type { MenuResult } from "../../../src/domain/camp/roofTent/menuPoll";
import { ROOF_TENT_SPEC } from "../../../src/domain/camp/spec";
import { asPlayerId, type PlayerId } from "../../../src/domain/shared/ids";
import type { RoofTentMount } from "../../../src/domain/shared/roofTent";
import { SUV_PROFILE } from "../../../src/domain/vehicle/kinds/suv/profile";
import { registerRoofTentEnter } from "../../../src/infrastructure/camp/bedrock/handlers/roofTentEnter";
import { createRoofTentMenu } from "../../../src/infrastructure/camp/bedrock/handlers/roofTentMenu";
import { registerRoofTentOccupantCleanup } from "../../../src/infrastructure/camp/bedrock/handlers/roofTentOccupantCleanup";
import { bedrockRoofTentPlayers as players } from "../../../src/infrastructure/camp/bedrock/roofTentPlayers";
import {
  ROOF_TENT_MENU_BUTTONS,
  ROOF_TENT_MENU_TITLE,
  ROOF_TENT_SEATED_HINT,
  ROOF_TENT_SNEAK_HINT,
  ROOF_TENT_TYPE,
} from "../../../src/infrastructure/camp/identifiers";
import { declareFormItem } from "../../../src/infrastructure/shared/formItem";
import { FakeRoofTentOccupantWorld } from "../../application/camp/fakeRoofTentOccupantWorld";

const game = vi.hoisted(() => ({
  interact: vi.fn(),
  itemUse: vi.fn(),
  timeout: vi.fn(),
  left: vi.fn(),
  died: vi.fn(),
  dimensionChanged: vi.fn(),
  run: vi.fn(),
  interval: vi.fn(),
  getEntity: vi.fn(),
  getAllPlayers: vi.fn(),
  tick: 1,
  dye: vi.fn(),
  show: vi.fn(),
  title: vi.fn(),
  button: vi.fn(),
}));
vi.mock("@minecraft/server", () => ({
  GameMode: {},
  Player: class {},
  system: {
    get currentTick() {
      return game.tick;
    },
    run: game.run,
    runTimeout: game.timeout,
    runInterval: game.interval,
  },
  world: {
    getEntity: game.getEntity,
    getAllPlayers: game.getAllPlayers,
    beforeEvents: { playerInteractWithEntity: { subscribe: game.interact } },
    afterEvents: {
      itemUse: { subscribe: game.itemUse },
      playerLeave: { subscribe: game.left },
      entityDie: { subscribe: game.died },
      playerDimensionChange: { subscribe: game.dimensionChanged },
    },
  },
}));
vi.mock("../../../src/infrastructure/shared/dyes", () => ({
  heldDye: game.dye,
}));
vi.mock("@minecraft/server-ui", () => ({
  FormCancelationReason: { UserBusy: "UserBusy", UserClosed: "UserClosed" },
  ActionFormData: class {
    title(key: unknown) {
      game.title(key);
      return this;
    }
    button(key: unknown) {
      game.button(key);
      return this;
    }
    show(player: unknown) {
      return game.show(player);
    }
  },
}));
const player = {
  id: "p",
  typeId: "minecraft:player",
  isValid: true,
  isSneaking: true,
  dimension: { id: "overworld" },
  location: { x: 0, y: 0, z: 0 },
  onScreenDisplay: { setActionBar: vi.fn() },
};
Object.setPrototypeOf(player, Player.prototype);
const target = {
  id: asRoofTentId("tent"),
  typeId: ROOF_TENT_TYPE,
  isValid: true,
  dimension: { id: "overworld" },
  location: { x: 0, y: 0, z: 0 },
};
let occupied: Map<RoofTentId, PlayerId>;
let occupants: FakeRoofTentOccupantWorld;
let leave: LeaveRoofTent;
let sleep: { execute: ReturnType<typeof vi.fn> };
let showMenu: (player: Player, id: RoofTentId) => Promise<MenuResult>;
function registerWatch(loadedTents: () => readonly RoofTentId[]) {
  const watch = new WatchRoofTentOccupants(
    occupants,
    leave,
    players,
    loadedTents,
  );
  registerRoofTentOccupantCleanup(watch);
  return watch;
}
const pid = asPlayerId("p");
const entranceReach = vi.fn(() => false);
const foot = {
  hostOf: vi.fn(),
  tentOfHost: vi.fn(),
  loadedTents: vi.fn(),
  atFoot: vi.fn(),
  canSeeEntryHint: vi.fn(),
};
function pollFoot() {
  game.interval.mock.calls[1]?.[0]();
}
function interact(tent = target) {
  const event = { player, target: tent, cancel: false };
  game.interact.mock.calls[0]?.[0](event);
  return event;
}
function flush() {
  const callbacks = game.run.mock.calls.splice(0);
  for (const [callback] of callbacks) callback();
}
function poll() {
  game.interval.mock.calls[0]?.[0]();
}
beforeEach(() => {
  vi.clearAllMocks();
  game.tick = 1;
  entranceReach.mockReturnValue(false);
  foot.tentOfHost.mockReturnValue(undefined);
  foot.loadedTents.mockReturnValue([]);
  foot.atFoot.mockReturnValue(false);
  foot.canSeeEntryHint.mockImplementation(() => foot.atFoot());
  game.getAllPlayers.mockReturnValue([player]);
  game.dye.mockReturnValue(undefined);
  game.show.mockResolvedValue({ canceled: false, selection: 0 });
  Object.assign(player, {
    isValid: true,
    isSneaking: true,
    location: { x: 0, y: 0, z: 0 },
  });
  Object.assign(target, { typeId: ROOF_TENT_TYPE, isValid: true });
  game.getEntity.mockImplementation((id: string) =>
    id === player.id ? player : undefined,
  );
  occupants = new FakeRoofTentOccupantWorld();
  occupied = occupants.occupants;
  occupants.occupiedBy = (player) =>
    foot
      .loadedTents()
      .map((tent: typeof target) => tent.id)
      .filter((id: RoofTentId) => occupied.get(id) === player);
  leave = new LeaveRoofTent(occupants);
  vi.spyOn(leave, "execute");
  sleep = { execute: vi.fn() };
  const form = createRoofTentMenu(
    new RoofTentMenu(occupants, sleep as unknown as SleepInRoofTent, leave),
  );
  showMenu = (player, id) => form.show(asPlayerId(player.id), id);
  const watch = registerWatch(() => []);
  const menu = new OpenRoofTentMenu(occupants, form, players, (delay, run) =>
    game.timeout(run, delay),
  );
  registerRoofTentEnter(
    new RoofTentEntry(
      new EnterRoofTent(occupants),
      watch,
      menu,
      occupants,
      players,
    ),
    menu,
    entranceReach,
    foot,
  );
});
it("cancels and defers one entry per player per tick, routing the occupant to the menu", async () => {
  expect(interact().cancel).toBe(true);
  interact();
  expect(occupants.moveInside).not.toHaveBeenCalled();
  flush();
  expect(occupants.moveInside).toHaveBeenCalledExactlyOnceWith(
    pid,
    asRoofTentId("tent"),
  );
  game.tick++;
  interact();
  flush();
  await vi.waitFor(() =>
    expect(sleep.execute).toHaveBeenCalledWith({
      playerId: pid,
      tentId: asRoofTentId("tent"),
    }),
  );
  expect(game.title).toHaveBeenCalledWith({ translate: ROOF_TENT_MENU_TITLE });
  expect(game.button.mock.calls).toEqual([
    [{ translate: ROOF_TENT_MENU_BUTTONS.sleep }],
    [{ translate: ROOF_TENT_MENU_BUTTONS.exit }],
  ]);
});
it("leaves dye interactions and unrelated entities to their own handlers", () => {
  game.dye.mockReturnValue("red");
  expect(interact().cancel).toBe(false);
  game.dye.mockReturnValue(undefined);
  target.typeId = "minecraft:pig";
  expect(interact().cancel).toBe(false);
  expect(game.run).not.toHaveBeenCalled();
});
it("requires reach and sneaking, with a hint for standing players", () => {
  player.location.x = ROOF_TENT_SPEC.interactReach + 0.01;
  interact();
  flush();
  expect(occupants.moveInside).not.toHaveBeenCalled();
  game.tick++;
  player.location.x = ROOF_TENT_SPEC.interactReach;
  player.isSneaking = false;
  interact();
  flush();
  expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledWith({
    translate: ROOF_TENT_SNEAK_HINT,
  });
  expect(occupants.moveInside).not.toHaveBeenCalled();
});
it.each(["player", asRoofTentId("tent")])(
  "ignores an invalid %s before the deferred interaction",
  (invalid) => {
    interact();
    if (invalid === "player") player.isValid = false;
    else target.isValid = false;
    flush();
    expect(occupants.moveInside).not.toHaveBeenCalled();
    expect(game.show).not.toHaveBeenCalled();
  },
);
it.each([{ canceled: true }, { selection: undefined }, { selection: 9 }])(
  "leaves the occupant inside on an unanswered form: %j",
  async (answer) => {
    occupied.set(asRoofTentId("tent"), pid);
    game.show.mockResolvedValue(answer);
    await showMenu(player as unknown as Player, asRoofTentId("tent"));
    expect(occupied.get(asRoofTentId("tent"))).toBe(pid);
    expect(leave.execute).not.toHaveBeenCalled();
    expect(sleep.execute).not.toHaveBeenCalled();
  },
);
it("guards concurrent forms and ignores a player invalidated while the form is open", async () => {
  occupied.set(asRoofTentId("tent"), pid);
  let resolve: (value: unknown) => void = () => {};
  game.show.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const pending = showMenu(player as unknown as Player, asRoofTentId("tent"));
  await showMenu(player as unknown as Player, asRoofTentId("tent"));
  expect(game.show).toHaveBeenCalledOnce();
  player.isValid = false;
  resolve({ selection: 1 });
  await pending;
  await showMenu(player as unknown as Player, asRoofTentId("tent"));
  expect(game.show).toHaveBeenCalledOnce();
  expect(leave.execute).not.toHaveBeenCalled();
});
it("gets out through the form and does not leave again on disconnect", async () => {
  interact();
  flush();
  game.show.mockResolvedValue({ selection: 1 });
  await showMenu(player as unknown as Player, asRoofTentId("tent"));
  game.left.mock.calls[0]?.[0]({ playerId: pid });
  expect(leave.execute).toHaveBeenCalledOnce();
  expect(occupants.placeOutside).toHaveBeenCalledExactlyOnceWith(
    pid,
    asRoofTentId("tent"),
  );
});
it.each(["leave", "death", "dimension"])(
  "cleans up once on %s even if another lifecycle event follows",
  (event) => {
    interact();
    flush();
    if (event === "leave") game.left.mock.calls[0]?.[0]({ playerId: pid });
    if (event === "death") game.died.mock.calls[0]?.[0]({ deadEntity: player });
    if (event === "dimension")
      game.dimensionChanged.mock.calls[0]?.[0]({ player });
    game.left.mock.calls[0]?.[0]({ playerId: pid });
    poll();
    expect(leave.execute).toHaveBeenCalledExactlyOnceWith({
      playerId: pid,
      tentId: asRoofTentId("tent"),
    });
    expect(occupied.has(asRoofTentId("tent"))).toBe(false);
    expect(occupants.reveal).toHaveBeenCalledExactlyOnceWith(pid);
  },
);
it("forgets host-ejected occupants without another exit even when offline", () => {
  interact();
  flush();
  game.getEntity.mockReturnValue(undefined);
  occupied.delete(asRoofTentId("tent"));
  poll();
  game.left.mock.calls[0]?.[0]({ playerId: pid });
  expect(leave.execute).not.toHaveBeenCalled();
});

it("enters from a reachable entrance beyond the entity interaction reach", () => {
  player.location.x = ROOF_TENT_SPEC.interactReach + 1;
  entranceReach.mockReturnValue(true);
  interact();
  expect(entranceReach).not.toHaveBeenCalled();
  flush();
  expect(entranceReach).toHaveBeenCalledExactlyOnceWith(target, player);
  expect(occupants.moveInside).toHaveBeenCalledExactlyOnceWith(
    pid,
    asRoofTentId("tent"),
  );
  expect(foot.tentOfHost).not.toHaveBeenCalled();
  expect(foot.atFoot).not.toHaveBeenCalled();
});
it("restores tracking of a persisted occupant after a reload and frees the tent", () => {
  game.interval.mockClear();
  registerWatch(() => [asRoofTentId("tent")]);
  occupied.set(asRoofTentId("tent"), pid);
  const run = game.interval.mock.calls[0]?.[0];
  player.isValid = false;
  run();
  expect(occupied.has(asRoofTentId("tent"))).toBe(false);
  expect(occupants.placeOutside).toHaveBeenCalledWith(
    pid,
    asRoofTentId("tent"),
  );
  expect(occupants.reveal).toHaveBeenCalledExactlyOnceWith(pid);
});

it("cancels vehicle-targeted sneak entry at the foot beyond entity reach", () => {
  const tent = { ...target };
  target.typeId = "yasu_ride:suv";
  player.location.x = ROOF_TENT_SPEC.interactReach + 1;
  foot.tentOfHost.mockReturnValue(tent);
  foot.atFoot.mockReturnValue(true);
  expect(interact().cancel).toBe(true);
  interact();
  flush();
  expect(occupants.moveInside).toHaveBeenCalledExactlyOnceWith(
    pid,
    asRoofTentId("tent"),
  );
  expect(entranceReach).not.toHaveBeenCalled();
});
it.each(["standing", "away", "dye"])(
  "leaves vehicle interaction untouched when %s",
  (condition) => {
    foot.tentOfHost.mockReturnValue({ ...target });
    foot.atFoot.mockReturnValue(condition !== "away");
    target.typeId = "yasu_ride:suv";
    player.isSneaking = condition !== "standing";
    if (condition === "dye") game.dye.mockReturnValue("red");
    expect(interact().cancel).toBe(false);
    expect(game.run).not.toHaveBeenCalled();
    flush();
    expect(occupants.moveInside).not.toHaveBeenCalled();
    expect(player.onScreenDisplay.setActionBar).not.toHaveBeenCalled();
  },
);
it.each(["sneak", "foot", "validity"])(
  "rechecks %s before deferred vehicle entry",
  (condition) => {
    const tent = { ...target };
    foot.tentOfHost.mockReturnValue(tent);
    foot.atFoot.mockReturnValue(true);
    target.typeId = "yasu_ride:suv";
    expect(interact().cancel).toBe(true);
    if (condition === "sneak") player.isSneaking = false;
    if (condition === "foot") foot.atFoot.mockReturnValue(false);
    if (condition === "validity") tent.isValid = false;
    flush();
    expect(occupants.moveInside).not.toHaveBeenCalled();
  },
);
it("passes nearby tent IDs and the sneaking player to the foot poll", () => {
  foot.loadedTents.mockReturnValue([target]);
  foot.atFoot.mockReturnValue(true);
  pollFoot();
  expect(occupants.moveInside).toHaveBeenCalledExactlyOnceWith(pid, target.id);
});
it("skips occupied tents and riding players in the proximity poll", () => {
  foot.loadedTents.mockReturnValue([target]);
  foot.atFoot.mockReturnValue(true);
  occupied.set(asRoofTentId("tent"), asPlayerId("other"));
  pollFoot();
  expect(occupants.moveInside).not.toHaveBeenCalled();
  occupied.clear();
  game.getAllPlayers.mockReturnValue([{ ...player, getComponent: () => ({}) }]);
  game.tick += 4;
  pollFoot();
  expect(occupants.moveInside).not.toHaveBeenCalled();
});

it("keeps the tent-targeted entrance fallback and sneak hint without foot access", () => {
  player.location.x = ROOF_TENT_SPEC.interactReach + 1;
  player.isSneaking = false;
  entranceReach.mockReturnValue(true);
  expect(interact().cancel).toBe(true);
  flush();
  expect(entranceReach).toHaveBeenCalledExactlyOnceWith(target, player);
  expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledExactlyOnceWith({
    translate: ROOF_TENT_SNEAK_HINT,
  });
  expect(occupants.moveInside).not.toHaveBeenCalled();
  expect(foot.tentOfHost).not.toHaveBeenCalled();
  expect(foot.atFoot).not.toHaveBeenCalled();
});

it("leaves a vehicle without a foot-access tent to its native interaction", () => {
  target.typeId = "yasu_ride:camper";
  foot.tentOfHost.mockReturnValue(undefined);
  foot.atFoot.mockReturnValue(true);
  expect(interact().cancel).toBe(false);
  expect(foot.tentOfHost).toHaveBeenCalledExactlyOnceWith(target.id);
  expect(foot.atFoot).not.toHaveBeenCalled();
  expect(game.run).not.toHaveBeenCalled();
  flush();
  expect(occupants.moveInside).not.toHaveBeenCalled();
});

it("does not enter a loaded tent when the player is away from its foot", () => {
  foot.loadedTents.mockReturnValue([target]);
  foot.atFoot.mockReturnValue(false);
  pollFoot();
  expect(foot.atFoot).toHaveBeenCalledExactlyOnceWith(target, player);
  expect(occupants.moveInside).not.toHaveBeenCalled();
  expect(player.onScreenDisplay.setActionBar).not.toHaveBeenCalled();
});

it("hints at 1.2 blocks from the ladder without triggering proximity entry", () => {
  const mount = SUV_PROFILE.roofTent as RoofTentMount;
  const host = { location: { x: 0, y: 0, z: 0 }, yaw: 0 };
  const entrance = entranceWorld(mount, host);
  player.location = { x: entrance.x + 1.2, y: 0, z: entrance.z };
  player.isSneaking = false;
  foot.loadedTents.mockReturnValue([target]);
  foot.atFoot.mockImplementation(() =>
    canStandAtFoot(mount, host, player.location),
  );
  foot.canSeeEntryHint.mockImplementation(() =>
    canSeeEntryHint(mount, host, player.location),
  );
  pollFoot();
  expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledExactlyOnceWith({
    translate: ROOF_TENT_SNEAK_HINT,
  });
  game.tick += 4;
  player.isSneaking = true;
  pollFoot();
  expect(occupants.moveInside).not.toHaveBeenCalled();
  expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledOnce();
  player.isSneaking = false;
  game.getAllPlayers.mockReturnValue([{ ...player, getComponent: () => ({}) }]);
  game.tick += 20;
  pollFoot();
  expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledOnce();
});

function useItem(source: unknown = player, typeId = "minecraft:apple") {
  game.itemUse.mock.calls[0]?.[0]({ source, itemStack: { typeId } });
}
async function pollMenu() {
  const callback = game.timeout.mock.calls.shift()?.[0];
  expect(callback).toBeDefined();
  await callback();
}
function expectSeatedHint() {
  expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledExactlyOnceWith({
    translate: ROOF_TENT_SEATED_HINT,
  });
}
it("does not open the tent menu for an item that opens its own form", () => {
  occupied.set(asRoofTentId("tent"), pid);
  foot.loadedTents.mockReturnValue([target]);
  declareFormItem("test:menu");
  useItem(player, "test:menu");
  expect(game.show).not.toHaveBeenCalled();
});
it("opens the menu on item use for a seated occupant of a loaded tent", async () => {
  occupied.set(asRoofTentId("tent"), pid);
  foot.loadedTents.mockReturnValue([target]);
  useItem();
  await vi.waitFor(() => expect(sleep.execute).toHaveBeenCalledOnce());
  expect(game.show).toHaveBeenCalledExactlyOnceWith(player);
});
it.each([
  "non-occupant",
  "unseated",
  "unknown seating",
  "non-player",
  "unloaded",
  "invalid",
])("ignores item use when %s", (condition) => {
  occupied.set(
    asRoofTentId("tent"),
    condition === "non-occupant" ? asPlayerId("other") : pid,
  );
  foot.loadedTents.mockReturnValue(condition === "unloaded" ? [] : [target]);
  if (condition === "unseated")
    vi.mocked(occupants.isSeated).mockReturnValue(false);
  if (condition === "unknown seating")
    vi.mocked(occupants.isSeated).mockReturnValue(undefined);
  if (condition === "invalid") player.isValid = false;
  useItem(condition === "non-player" ? { ...player } : player);
  expect(game.show).not.toHaveBeenCalled();
  expect(leave.execute).not.toHaveBeenCalled();
});
it("auto-opens after seating while sneak stays held, then retries only busy forms", async () => {
  interact();
  flush();
  expect(game.timeout).toHaveBeenLastCalledWith(expect.any(Function), 5);
  vi.mocked(occupants.isSeated).mockReturnValue(false);
  await pollMenu();
  expect(game.show).not.toHaveBeenCalled();
  vi.mocked(occupants.isSeated).mockReturnValue(true);
  game.show
    .mockResolvedValueOnce({ canceled: true, cancelationReason: "UserBusy" })
    .mockResolvedValueOnce({ canceled: true, cancelationReason: "UserClosed" });
  await pollMenu();
  expect(game.show).toHaveBeenCalledOnce();
  expect(player.onScreenDisplay.setActionBar).not.toHaveBeenCalled();
  await pollMenu();
  expect(game.show).toHaveBeenCalledTimes(2);
  expectSeatedHint();
  expect(player.isSneaking).toBe(true);
  expect(game.timeout.mock.calls).toHaveLength(0);
  expect(occupied.get(asRoofTentId("tent"))).toBe(pid);
  expect(leave.execute).not.toHaveBeenCalled();
});
it.each([
  [{ cancelationReason: "UserBusy" }, "busy"],
  [{ canceled: true }, "dismissed"],
  [{ selection: 0 }, "answered"],
  [{ selection: 1 }, "answered"],
] as const)(
  "reports the roof tent form outcome %j as %s",
  async (answer, result) => {
    occupied.set(asRoofTentId("tent"), pid);
    game.show.mockResolvedValue(answer);
    expect(
      await showMenu(player as unknown as Player, asRoofTentId("tent")),
    ).toBe(result);
    if ("selection" in answer && answer.selection === 1)
      expect(leave.execute).toHaveBeenCalledExactlyOnceWith({
        playerId: pid,
        tentId: target.id,
      });
  },
);

it("syncs ceilings for every loaded tent on each twenty-tick restore scan", () => {
  game.interval.mockClear();
  registerWatch(() => [asRoofTentId("tent"), asRoofTentId("empty")]);
  occupied.set(asRoofTentId("tent"), pid);
  poll();
  expect(occupants.syncCeiling).toHaveBeenNthCalledWith(
    1,
    asRoofTentId("tent"),
  );
  expect(occupants.syncCeiling).toHaveBeenNthCalledWith(2, "empty");
  for (let i = 0; i < 19; i++) poll();
  expect(occupants.syncCeiling).toHaveBeenCalledTimes(2);
  poll();
  expect(occupants.syncCeiling).toHaveBeenCalledTimes(4);
});
