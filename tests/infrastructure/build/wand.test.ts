import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { PressGaps } from "../../../src/application/build/pressGaps";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { borrowedClipboard } from "../../../src/domain/build/clipboard/clipboard";
import { selectionOf } from "../../../src/domain/build/selection";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { Debounces } from "../../../src/domain/shared/debounce";
import { asPlayerId, type PlayerId } from "../../../src/domain/shared/ids";
import { registerWand } from "../../../src/infrastructure/build/bedrock/handlers/wand";
import {
  BUILD_UNDO_TYPE,
  PASTE_PLACE_TYPE,
  PASTE_ROTATE_TYPE,
  SELECTION_WAND_TYPE,
} from "../../../src/infrastructure/build/identifiers";
import { nether } from "../../application/build/fakes";
import { wandFixture } from "../../application/build/fakes/pressWand";
import {
  holdClipboard,
  structureClipboard,
} from "../../support/buildClipboard";
import {
  holdClipboard as copyToClipboard,
  enterHeightStep,
} from "../../support/buildSession";

const menus = {
  showContentsMenu: vi.fn(),
  showTerraceMenu: vi.fn(),
  showStairContentsMenu: vi.fn(),
  showUtilityMenu: vi.fn(),
  showStructurePicker: vi.fn(),
  showPasteMenu: vi.fn(),
};

const engine = vi.hoisted(() => {
  const handlers = new Map<string, (event: unknown) => void>();
  const scheduled: (() => void)[] = [];
  const event = (name: string) => ({
    subscribe: (handler: (event: unknown) => void) =>
      handlers.set(name, handler),
  });
  return { handlers, scheduled, event, tick: 0 };
});
vi.mock("@minecraft/server", () => ({
  Direction: { Up: "Up", West: "West" },
  world: {
    afterEvents: {
      entityHitBlock: engine.event("hit"),
      itemUse: engine.event("use"),
    },
    beforeEvents: {
      playerBreakBlock: engine.event("break"),
      playerInteractWithBlock: engine.event("interact"),
    },
  },
  system: {
    run: (callback: () => void) => engine.scheduled.push(callback),
    get currentTick() {
      return engine.tick;
    },
  },
}));

const id = asPlayerId("p");
const stone = blockStateOf("minecraft:stone");
const start = cellOf({ x: 0, y: 5, z: 0 });
const end = cellOf({ ...start, x: 4, z: 4 });
const ray = { origin: start, direction: { x: 1, y: 0, z: 0 } };

function setup() {
  vi.clearAllMocks();
  engine.tick = 0;
  engine.scheduled.length = 0;
  const debounce = new Debounces<PlayerId>(BUILD_SPEC.pressDebounceTicks);
  const f = wandFixture((id, tick) => {
    debounce.press(id, tick);
  });
  const player = {
    id,
    isValid: true,
    isSneaking: false,
    dimension: { id: nether },
    held: SELECTION_WAND_TYPE,
    selectedSlotIndex: 0,
    getComponent: () => ({
      container: { getItem: () => ({ typeId: player.held }) },
    }),
  };
  f.world.put(start, stone);
  registerWand({
    repo: f.repo,
    aim: f.aim,
    pressWand: f.press,
    menus,
    debounce,
    pasteDebounce: new Debounces(BUILD_SPEC.pasteRepeatTicks),
    pressGaps: new PressGaps(),
  });
  const interact = (
    location = start,
    isFirstEvent = true,
    blockFace = "Up",
  ) => {
    const event = {
      player,
      block: { dimension: player.dimension, location },
      blockFace,
      isFirstEvent,
      cancel: false,
    };
    engine.handlers.get("interact")?.(event);
    return event;
  };
  const flush = () => {
    for (const run of engine.scheduled.splice(0)) run();
  };
  const use = () =>
    engine.handlers.get("use")?.({
      source: player,
      itemStack: { typeId: player.held },
    });
  const flow = () => f.repo.get(id)?.flow;
  return { ...f, player, interact, flush, use, flow };
}

it("cancels wand interactions and defers only the first block event", async () => {
  await fc.assert(
    fc.property(
      fc.integer(),
      fc.integer(),
      fc.integer(),
      fc.boolean(),
      (x, y, z, holding) => {
        const f = setup();
        const cell = cellOf({ x, y, z });
        f.world.put(cell, stone);
        if (!holding) f.player.held = "minecraft:stick";
        const breaking = { player: f.player, cancel: false };
        engine.handlers.get("break")?.(breaking);
        expect(breaking.cancel).toBe(holding);
        expect(engine.handlers.has("hit")).toBe(false);
        expect(f.interact(cell).cancel).toBe(holding);
        f.interact(cell, false);
        expect(f.flow()).toBeUndefined();
        expect(engine.scheduled).toHaveLength(holding ? 1 : 0);
        f.flush();
        if (holding)
          expect(f.flow()).toMatchObject({
            kind: "point1",
            start: { dimensionId: nether, cell },
          });
        else expect(f.flow()).toBeUndefined();
      },
    ),
  );
});

it("passes the interacted block face to the deferred wand press", () => {
  const f = setup();
  const execute = vi.spyOn(f.press, "execute");
  f.interact(start, true, "West");
  f.flush();
  expect(execute).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      tap: { dimensionId: nether, cell: start, face: "west" },
    }),
  );
});

it.each(["invalid", "changed intent"] as const)(
  "drops a deferred press when the player or flow changed (%s)",
  (reason) => {
    const f = setup();
    f.interact();
    if (reason === "invalid") f.player.isValid = false;
    else {
      const session = f.repo.getOrCreate(id);
      copyToClipboard(
        session,
        selectionOf(nether, cellBox(start, start), stone),
        structureClipboard(cellBox(start, start), () => stone),
      );
    }
    const before = f.flow();
    f.flush();
    expect(f.flow()).toBe(before);
  },
);

it("ignores air without a session, invalid players, unrelated items and unavailable endpoint aim", () => {
  const f = setup();
  f.aim.target = { input: "pointer", ray };
  f.use();
  expect(f.flow()).toBeUndefined();
  f.interact();
  f.flush();
  const before = f.flow();
  const execute = vi.spyOn(f.press, "execute");
  f.player.isValid = false;
  engine.tick += BUILD_SPEC.pressDebounceTicks + 1;
  f.use();
  f.player.isValid = true;
  for (const type of [
    "minecraft:stick",
    PASTE_ROTATE_TYPE,
    PASTE_PLACE_TYPE,
    BUILD_UNDO_TYPE,
  ]) {
    f.player.held = type;
    engine.tick += BUILD_SPEC.pressDebounceTicks + 1;
    f.use();
  }
  expect(execute).not.toHaveBeenCalled();
  f.player.held = SELECTION_WAND_TYPE;
  engine.tick += BUILD_SPEC.pressDebounceTicks;
  f.aim.target = undefined;
  f.use();
  expect(f.flow()).toBe(before);
  expect(menus.showUtilityMenu).not.toHaveBeenCalled();
});

it.each(["touch", "pointer"] as const)(
  "shares a height or menu gesture across block and held item use on %s",
  (input) => {
    const f = setup();
    f.interact();
    f.flush();
    f.aim.target = { input, ray, block: { cell: end, face: "up" } };
    f.use();
    expect(f.flow()?.kind).toBe("point1");
    f.interact(end);
    f.flush();
    expect(f.flow()?.kind).toBe("baseHeight");
    for (const kind of ["baseHeight", "selected"] as const) {
      engine.tick += BUILD_SPEC.pressDebounceTicks;
      const opened = menus.showUtilityMenu.mock.calls.length;
      expect(f.interact(end).cancel).toBe(true);
      f.use();
      f.interact(end, false);
      expect(f.flow()?.kind).toBe(kind);
      expect(menus.showUtilityMenu).toHaveBeenCalledTimes(opened);
      f.flush();
      for (const delta of [1, 3, 4]) {
        engine.tick += delta;
        f.use();
      }
      expect(f.flow()?.kind).toBe("selected");
      expect(menus.showUtilityMenu).toHaveBeenCalledTimes(opened + 1);
    }
  },
);

it.each(["air", "block"] as const)(
  "opens roof contents once on a held %s press",
  (target) => {
    const f = setup();
    const session = f.repo.getOrCreate(id);
    f.interact();
    f.flush();
    f.interact(end);
    f.flush();
    f.press.execute({ playerId: id, intent: "confirmLiveHeight", ray });
    enterHeightStep(session, "gable");
    f.player.isSneaking = true;
    f.aim.target = {
      input: "touch",
      ray,
      block: target === "block" ? { cell: end, face: "up" } : undefined,
    };
    if (target === "block") f.interact(end);
    f.use();
    f.flush();
    engine.tick++;
    f.use();
    expect(menus.showContentsMenu).toHaveBeenCalledExactlyOnceWith(f.player);
  },
);

it.each(["stairs", "terrace"] as const)(
  "requires a quiet gap to confirm a %s goal across both wand event routes",
  (op) => {
    const f = setup();
    f.interact();
    f.flush();
    f.interact({ ...start, x: 2 });
    f.flush();
    const session = f.repo.getOrCreate(id);
    expect(session.chooseStairs(op)).toBeUndefined();
    const read = vi.spyOn(f.aim, "aim");
    const showMenu =
      op === "stairs" ? menus.showStairContentsMenu : menus.showTerraceMenu;
    const goal = cellOf({ ...end, y: start.y + 2 });
    engine.tick = 20;
    f.interact(goal);
    f.use();
    f.flush();
    expect(f.flow()).toMatchObject({
      kind: "stairAim",
      goalTap: { cell: goal },
    });

    // A held block event still counts, even though only first events reach the flow.
    engine.tick = 28;
    f.interact(goal, false);
    engine.tick = 36;
    f.use();
    expect(showMenu).not.toHaveBeenCalled();
    engine.tick = 44;
    f.interact(goal, true, "West");
    f.flush();
    expect(showMenu).not.toHaveBeenCalled();
    engine.tick = 53;
    f.use();
    expect(f.flow()?.kind).toBe("stairContents");
    expect(showMenu).toHaveBeenCalledExactlyOnceWith(f.player);
    expect(read).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "claims both press windows for a paste block tap (sneaking: %s)",
  (sneaking) => {
    const f = setup();
    const session = f.repo.getOrCreate(id);
    holdClipboard(
      session,
      structureClipboard(cellBox(start, start), () => stone, f.structures),
    );
    session.resumePasteAim();
    const read = vi.spyOn(f.aim, "aim");
    const execute = vi.spyOn(f.press, "execute");
    f.player.isSneaking = sneaking;
    f.interact(start);
    f.use();
    f.flush();
    expect(f.flow()).toMatchObject({ kind: "pasteAim", tap: { cell: start } });
    expect(menus.showPasteMenu).not.toHaveBeenCalled();
    expect(f.onPasted).not.toHaveBeenCalled();

    engine.tick += BUILD_SPEC.tapConfirmQuietTicks + 1;
    f.interact(start);
    f.use();
    f.flush();
    expect(f.flow()).toEqual({ kind: "pasteAim", manualTurn: 0 });
    expect(f.onPasted).toHaveBeenCalledExactlyOnceWith(id, engine.tick);
    expect(menus.showPasteMenu).not.toHaveBeenCalled();
    expect(execute.mock.calls.map(([command]) => command.intent)).toEqual([
      "tapPaste",
      "tapPaste",
    ]);
    expect(read).not.toHaveBeenCalled();
  },
);

it.each(["air", "block"])(
  "opens the picker once on a placer %s press without a session",
  (route) => {
    const f = setup();
    f.player.held = "yasu_build:structure_placer";
    const breaking = { player: f.player, cancel: false };
    engine.handlers.get("break")?.(breaking);
    expect(breaking.cancel).toBe(false);
    if (route === "block") expect(f.interact().cancel).toBe(true);
    f.use();
    f.flush();
    expect(menus.showStructurePicker).toHaveBeenCalledExactlyOnceWith(f.player);
    expect(f.flow()).toBeUndefined();
  },
);

it.each(["block", "air"])(
  "opens the picker on a placer %s press while aiming a copied clipboard",
  (route) => {
    const f = setup();
    f.player.held = "yasu_build:structure_placer";
    const session = f.repo.getOrCreate(id);
    holdClipboard(
      session,
      structureClipboard(cellBox(start, start), () => stone, f.structures),
    );
    expect(session.resumePasteAim()).toBe(true);
    if (route === "block") {
      expect(f.interact().cancel).toBe(true);
      f.flush();
    } else {
      engine.tick += BUILD_SPEC.pressDebounceTicks + 1;
      f.use();
    }
    expect(menus.showStructurePicker).toHaveBeenCalledExactlyOnceWith(f.player);
    expect(f.flow()).toEqual({ kind: "pasteAim", manualTurn: 0 });
    expect(menus.showPasteMenu).not.toHaveBeenCalled();
  },
);

it("allows breaking blocks with the placer in an idle session", () => {
  const f = setup();
  f.player.held = "yasu_build:structure_placer";
  expect(f.repo.getOrCreate(id).flow.kind).toBe("idle");
  const breaking = { player: f.player, cancel: false };
  engine.handlers.get("break")?.(breaking);
  expect(breaking.cancel).toBe(false);
});

it("cancels breaks and taps a borrowed structure with the placer, keeping the air menu", () => {
  const f = setup();
  f.player.held = "yasu_build:structure_placer";
  f.repo.getOrCreate(id).loadStructure(
    borrowedClipboard({
      name: structureHandle("house:a"),
      size: { x: 2, y: 3, z: 4 },
      front: "south",
      lift: 0,
    }),
  );
  const breaking = { player: f.player, cancel: false };
  engine.handlers.get("break")?.(breaking);
  expect(breaking.cancel).toBe(true);
  expect(f.interact().cancel).toBe(true);
  f.use();
  f.flush();
  expect(f.flow()).toMatchObject({ kind: "pasteAim", tap: { cell: start } });
  expect(menus.showPasteMenu).not.toHaveBeenCalled();
  engine.tick += BUILD_SPEC.pressDebounceTicks + 1;
  f.use();
  expect(menus.showPasteMenu).toHaveBeenCalledWith(f.player);
  expect(menus.showStructurePicker).not.toHaveBeenCalled();
});
