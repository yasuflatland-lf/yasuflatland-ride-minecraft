import { type Player, world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { EditJobs } from "../../../src/application/build/editJobs";
import { PasteAt } from "../../../src/application/build/pasteAt";
import { PressGaps } from "../../../src/application/build/pressGaps";
import { PressPasteAim } from "../../../src/application/build/pressPasteAim";
import { PressUndo } from "../../../src/application/build/pressUndo";
import { ResolvePasteTarget } from "../../../src/application/build/resolvePasteTarget";
import { RotatePasteAim } from "../../../src/application/build/rotatePasteAim";
import { StepBackSelection } from "../../../src/application/build/stepBackSelection";
import { UndoEdit } from "../../../src/application/build/undoEdit";
import { AIR, blockStateOf } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { cellBox } from "../../../src/domain/build/box";
import { selectionOf } from "../../../src/domain/build/selection";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { Debounces } from "../../../src/domain/shared/debounce";
import { asPlayerId, type PlayerId } from "../../../src/domain/shared/ids";
import { registerPasteControls } from "../../../src/infrastructure/build/bedrock/handlers/pasteControls";
import {
  BUILD_UNDO_TYPE,
  PASTE_PLACE_TYPE,
  PASTE_ROTATE_TYPE,
  SELECTION_WAND_TYPE,
} from "../../../src/infrastructure/build/identifiers";
import { DescribeBuild } from "../../../src/infrastructure/build/testHooks/describeBuild";
import { TEST_PRESS_EVENT } from "../../../src/infrastructure/build/testHooks/identifiers";
import { registerTestPress } from "../../../src/infrastructure/build/testHooks/testPress";
import {
  FakeBuildPlayers,
  FakeFeedback,
  FakeGroundProbe,
  FakeSessions,
  FakeWorld,
  fakePlacerMemory,
  nether,
} from "../../application/build/fakes";
import { FakeStructureStore } from "../../application/build/fakes/structureStore";
import { NETHER_RANGE } from "../../helpers/buildHeightRange";
import { structureClipboard } from "../../support/buildClipboard";
import { selectBetween } from "../../support/buildSession";

const engine = vi.hoisted(() => {
  const handlers = new Map<string, (event: unknown) => void>();
  const event = (name: string) => ({
    subscribe: (fn: (event: unknown) => void) => handlers.set(name, fn),
  });
  return { handlers, event, tick: 0, queue: [] as (() => void)[] };
});
vi.mock("@minecraft/server", () => ({
  ScriptEventSource: { Server: "Server" },
  world: {
    getAllPlayers: vi.fn(),
    afterEvents: { itemUse: engine.event("use") },
    beforeEvents: {
      playerInteractWithBlock: engine.event("interact"),
      playerBreakBlock: engine.event("break"),
    },
  },
  system: {
    afterEvents: { scriptEventReceive: engine.event("script") },
    runTimeout: vi.fn(),
    run: (fn: () => void) => engine.queue.push(fn),
    get currentTick() {
      return engine.tick;
    },
  },
}));

vi.mock("@minecraft/server-ui", () => ({
  ActionFormData: vi.fn(),
}));

function setup(typeId = PASTE_ROTATE_TYPE, active = true) {
  engine.tick = 0;
  engine.queue.length = 0;
  const feedback = new FakeFeedback();
  const structures = new FakeStructureStore();
  const repo = new FakeSessions(structures);
  const cell = cellOf({ x: 0, y: 60, z: 0 });
  function createPlayer(id: PlayerId) {
    const session = repo.getOrCreate(id);
    if (active)
      session.completeCopy(
        selectionOf(nether, cellBox(cell, cell), AIR),
        structureClipboard(cellBox(cell, cell), undefined, structures),
      );
    if (typeId === PASTE_PLACE_TYPE)
      session.tapPaste(blockTapOf(nether, cell, "up"), 0, "east");
    const player = {
      id,
      isValid: true,
      isSneaking: false,
      dimension: { id: nether },
      selectedSlotIndex: 0,
      heldTypeId: typeId,
      getComponent: () => ({
        container: { getItem: () => ({ typeId: player.heldTypeId }) },
      }),
    };
    const use = (item = typeId) =>
      engine.handlers.get("use")?.({
        source: player,
        itemStack: { typeId: item },
      });
    const interact = (isFirstEvent = true) => {
      const event = {
        player,
        isFirstEvent,
        cancel: false,
        block: { dimension: player.dimension, location: cell },
      };
      engine.handlers.get("interact")?.(event);
      return event;
    };
    return { id, session, player, use, interact };
  }
  const first = createPlayer(asPlayerId("p"));
  structures.calls.length = 0;
  const rotatePasteAim = new RotatePasteAim(repo, fakePlacerMemory(), feedback);
  const pressPasteAim = new PressPasteAim(
    repo,
    new PasteAt(
      repo,
      new FakeWorld(),
      feedback,
      structures,
      new FakeBuildPlayers(),
      { hide: () => {} },
    ),
    feedback,
    new ResolvePasteTarget(repo, new FakeGroundProbe()),
    { facingOf: () => "east" },
    { standOf: () => undefined },
  );
  const rotate = vi.spyOn(rotatePasteAim, "execute");
  const place = vi.spyOn(pressPasteAim, "execute");
  const blocks = new FakeWorld();
  const log = { warn: vi.fn(), info: vi.fn(), error: vi.fn() };
  const jobs = new EditJobs(
    repo,
    blocks,
    feedback,
    log,
    new FakeBuildPlayers(),
  );
  const undoEdit = new UndoEdit(
    repo,
    feedback,
    jobs,
    blocks,
    structures,
    log,
    new FakeBuildPlayers(),
  );
  const pressUndo = new PressUndo(
    new StepBackSelection(repo, feedback),
    undoEdit,
  );
  const undo = vi.spyOn(pressUndo, "execute");
  const undoDebounce = new Debounces<PlayerId>(BUILD_SPEC.pasteRepeatTicks);
  const refresh = vi.fn();
  const refreshAfterPastePress = vi.fn();
  const rotateDebounce = new Debounces<PlayerId>(
    BUILD_SPEC.rotateDebounceTicks,
  );
  const pasteDebounce = new Debounces<PlayerId>(BUILD_SPEC.pasteRepeatTicks);
  const rotateSelection = {
    execute: vi.fn((_cmd: { playerId: PlayerId }) => "rotated" as const),
  };
  const pressPasteControl = registerPasteControls({
    repo,
    pressGaps: new PressGaps(),
    rotatePasteAim,
    rotateSelection,
    pressPasteAim,
    pressUndo,
    undoDebounce,
    rotateDebounce,
    pasteDebounce,
    refresh,
    refreshAfterPastePress,
  });
  return {
    ...first,
    createPlayer,
    cell,
    undo,
    pasteDebounce,
    pressPasteControl,
    rotateSelection,
    repo,
    feedback,
    structures,
    rotate,
    place,
    refresh,
    refreshAfterPastePress,
  };
}

function flush() {
  engine.tick += 1;
  for (const fn of engine.queue.splice(0)) fn();
}

const tools = {
  rotate: PASTE_ROTATE_TYPE,
  rotateSelection: PASTE_ROTATE_TYPE,
  place: PASTE_PLACE_TYPE,
  undo: BUILD_UNDO_TYPE,
};
type Tool = keyof typeof tools;
const windows = {
  rotate: BUILD_SPEC.rotateDebounceTicks,
  place: BUILD_SPEC.pasteRepeatTicks,
  undo: BUILD_SPEC.pasteRepeatTicks,
};

const press = {
  player: fc.constantFrom<0 | 1>(0, 1),
  tool: fc.constantFrom<Tool>("rotate", "rotateSelection", "place", "undo"),
};
const events = fc.oneof(
  fc.record({
    kind: fc.constant("itemUse" as const),
    ...press,
    returned: fc.boolean(),
  }),
  fc.record({
    kind: fc.constant("blockInteract" as const),
    ...press,
    returned: fc.constant(true as const),
  }),
  fc.record({
    kind: fc.constant("blockInteract" as const),
    ...press,
    returned: fc.constant(false as const),
    isFirstEvent: fc.boolean(),
  }),
  fc.record({
    kind: fc.constant("advance" as const),
    ticks: fc.integer({ min: 1, max: BUILD_SPEC.pasteRepeatTicks }),
  }),
  fc.constant({ kind: "flush" } as const),
);
type PressEvent = typeof events extends fc.Arbitrary<infer T> ? T : never;

function pressModel(playerId: PlayerId) {
  const last = { rotate: -Infinity, place: -Infinity, undo: -Infinity };
  const selection = { playerId, dimensionId: nether };
  const calls = {
    rotate: 0,
    rotateSelection: [] as [typeof selection][],
    place: [] as number[],
    undo: 0,
    refresh: [] as [PlayerId, number][],
    refreshAfterPastePress: [] as [PlayerId, number][],
  };
  return {
    calls,
    attempt(tool: Tool, tick: number, heldRepeat = false) {
      const key = tool === "rotateSelection" ? "rotate" : tool;
      const gap = tick - last[key];
      last[key] = tick;
      if (heldRepeat || gap < windows[key]) return;
      if (tool === "place") {
        calls.place.push(gap);
        calls.refreshAfterPastePress.push([playerId, tick]);
      } else if (tool === "rotateSelection") {
        calls.rotateSelection.push([selection]);
      } else {
        calls[tool]++;
        calls.refresh.push([playerId, tick]);
      }
    },
  };
}

function checkPresses(sequence: PressEvent[]) {
  const e = setup();
  e.rotate.mockReturnValue("rotated");
  e.place.mockReturnValue("aiming");
  e.undo.mockReturnValue("stepped");
  function builder(input: ReturnType<typeof e.createPlayer>) {
    input.session.putBackUndo({
      kind: "cells",
      record: {
        dimensionId: nether,
        changes: [
          { cell: e.cell, before: AIR, after: blockStateOf("minecraft:stone") },
        ],
      },
    });
    return { input, model: pressModel(input.id), held: "rotate" as Tool };
  }
  const players = [
    builder(e),
    builder(e.createPlayer(asPlayerId("other"))),
  ] as const;
  let tick = 0;
  const pending: (typeof players)[number][] = [];
  for (const event of sequence) {
    if (event.kind === "advance") {
      tick += event.ticks;
      engine.tick += event.ticks;
    } else if (event.kind === "flush") {
      tick++;
      flush();
      for (const player of pending) player.model.attempt(player.held, tick);
      pending.length = 0;
    } else {
      const player = players[event.player];
      const { input, model } = player;
      const { tool } = event;
      player.held = tool;
      input.player.heldTypeId = tools[tool];
      if (
        tool === "rotateSelection" &&
        input.session.flow.kind === "pasteAim"
      ) {
        input.session.startNewCopy();
        selectBetween(input.session, {
          dimensionId: nether,
          from: e.cell,
          to: e.cell,
          material: AIR,
          range: NETHER_RANGE,
        });
      } else if (tool !== "rotateSelection") input.session.resumePasteAim();

      if (event.returned) {
        e.pressPasteControl[event.kind](input.player as unknown as Player);
        if (event.kind === "itemUse") model.attempt(tool, tick);
        else pending.push(player);
      } else if (event.kind === "itemUse") {
        input.use(tools[tool]);
        model.attempt(tool, tick);
      } else {
        expect(input.interact(event.isFirstEvent).cancel).toBe(true);
        if (event.isFirstEvent) pending.push(player);
        else if (tool === "place") model.attempt(tool, tick, true);
      }
    }
    for (const { input, model } of players) {
      const mine = ([cmd]: [{ playerId: PlayerId }]) =>
        cmd.playerId === input.id;
      const refreshed = ([id]: unknown[]) => id === input.id;
      expect({
        rotate: e.rotate.mock.calls.filter(mine).length,
        rotateSelection: e.rotateSelection.execute.mock.calls.filter(mine),
        place: e.place.mock.calls.filter(mine).map(([cmd]) => cmd.quietTicks),
        undo: e.undo.mock.calls.filter(mine).length,
        refresh: e.refresh.mock.calls.filter(refreshed),
        refreshAfterPastePress:
          e.refreshAfterPastePress.mock.calls.filter(refreshed),
      }).toStrictEqual(model.calls);
    }
  }
}

it("one press causes one action", async () => {
  const use = (tool: Tool, player: 0 | 1 = 0, returned = false) => ({
    kind: "itemUse" as const,
    player,
    tool,
    returned,
  });
  const tap = (tool: Tool, isFirstEvent = true) => ({
    kind: "blockInteract" as const,
    player: 0 as const,
    tool,
    returned: false as const,
    isFirstEvent,
  });
  const advance = (ticks: number) => ({ kind: "advance" as const, ticks });
  const drain = { kind: "flush" } as const;
  const examples: [PressEvent[]][] = [];
  for (const tool of ["rotate", "place", "undo"] as const) {
    const window = windows[tool];
    examples.push(
      [[tap(tool), drain, use(tool)]],
      [[tap(tool), use(tool), drain]],
      [[use(tool), tap(tool), drain]],
      [[use(tool, 0, true), tap(tool), drain]],
      [
        [
          { kind: "blockInteract", player: 0, tool, returned: true },
          drain,
          use(tool),
        ],
      ],
      [[tap(tool, false), drain, use(tool)]],
      [
        [
          use(tool),
          use(tool, 1),
          advance(window - 1),
          use(tool),
          advance(1),
          use(tool),
          advance(window),
          use(tool),
        ],
      ],
    );
  }
  examples.push(
    [[use("rotateSelection"), use("rotate"), use("place"), use("undo")]],
    [[use("rotate"), use("rotateSelection")]],
    [[tap("place", false), use("place")]],
    [[tap("place", false), advance(windows.place), use("place")]],
  );
  await fc.assert(
    fc.property(
      fc.array(events, { minLength: 1, maxLength: 30, size: "max" }),
      checkPresses,
    ),
    {
      numRuns: 200 + examples.length,
      examples,
    },
  );
});

it("shares the Paste Place debounce window with the wand", () => {
  const e = setup(PASTE_PLACE_TYPE);
  e.pasteDebounce.record(e.id, engine.tick);
  e.use();
  expect(e.place).not.toHaveBeenCalled();
  engine.tick += BUILD_SPEC.pasteRepeatTicks;
  e.use();
  expect(e.place).toHaveBeenCalledTimes(1);
});

it("rotates the clipboard and immediately refreshes only its owner", () => {
  const e = setup();
  engine.tick = 3;
  e.use();
  expect(e.session.flow).toEqual({ kind: "pasteAim", manualTurn: 1 });
  expect(e.refresh).toHaveBeenCalledExactlyOnceWith(e.id, 3);
  expect(e.place).not.toHaveBeenCalled();
  expect(e.structures.calls).toEqual([]);
});

it.each([PASTE_ROTATE_TYPE, PASTE_PLACE_TYPE])(
  "shows only the inactive hint for %s without entering build mode",
  (item) => {
    const e = setup(item, false);
    e.repo.remove(e.id);
    e.use();
    expect(e.feedback.messages).toEqual([
      expect.objectContaining({ message: "pasteInactive" }),
    ]);
    expect(e.repo.get(e.id)).toBeUndefined();
    expect(e.refresh).not.toHaveBeenCalled();
    expect(e.structures.calls).toEqual([]);
  },
);

it("immediately refreshes once when Place resumes aiming", () => {
  const e = setup(PASTE_PLACE_TYPE);
  e.session.startNewCopy();
  engine.tick = 11;
  e.use();
  expect(e.refreshAfterPastePress).toHaveBeenCalledExactlyOnceWith(e.id, 11);
  expect(e.refresh).not.toHaveBeenCalled();
  expect(e.structures.calls).toEqual([]);
});

it("places at the stored tap without sneaking", () => {
  const e = setup(PASTE_PLACE_TYPE);
  engine.tick = 11;
  e.use();
  expect(e.place).toHaveBeenCalledExactlyOnceWith({
    playerId: e.id,
    dimensionId: nether,
    quietTicks: Infinity,
    tick: 11,
    sneaking: false,
    intent: "place",
  });
  expect(e.structures.calls.at(-1)?.kind).toBe("place");
  expect(e.rotate).not.toHaveBeenCalled();
  expect(e.refreshAfterPastePress).toHaveBeenCalledExactlyOnceWith(e.id, 11);
});

it.each([PASTE_ROTATE_TYPE, PASTE_PLACE_TYPE])(
  "shows only the inactive hint for a %s block tap before Copy",
  (item) => {
    const e = setup(item, false);
    e.repo.remove(e.id);
    expect(e.interact().cancel).toBe(true);
    flush();
    expect(e.feedback.messages).toEqual([
      expect.objectContaining({ message: "pasteInactive" }),
    ]);
    expect(e.repo.get(e.id)).toBeUndefined();
    expect(e.refresh).not.toHaveBeenCalled();
    expect(e.structures.calls).toEqual([]);
  },
);

it.each([PASTE_ROTATE_TYPE, PASTE_PLACE_TYPE, BUILD_UNDO_TYPE])(
  "ignores a scheduled %s tap if the player becomes invalid or changes to a non-control item",
  (item) => {
    for (const change of ["invalid", "wand", "empty"]) {
      const e = setup(item);
      e.interact();
      if (change === "invalid") e.player.isValid = false;
      else e.player.heldTypeId = change === "wand" ? SELECTION_WAND_TYPE : "";
      flush();
      expect(e.rotate).not.toHaveBeenCalled();
      expect(e.place).not.toHaveBeenCalled();
      expect(e.refresh).not.toHaveBeenCalled();
      expect(e.undo).not.toHaveBeenCalled();
      expect(e.structures.calls).toEqual([]);
      expect(e.feedback.messages).toEqual([]);
    }
  },
);

it.each([PASTE_ROTATE_TYPE, PASTE_PLACE_TYPE])(
  "cancels %s breaks only in pasteAim",
  (item) => {
    for (const active of [false, true]) {
      const e = setup(item, active);
      const event = { player: e.player, cancel: false };
      engine.handlers.get("break")?.(event);
      expect(event.cancel).toBe(active);
      expect(e.rotate).not.toHaveBeenCalled();
      expect(e.place).not.toHaveBeenCalled();
    }
  },
);

it.each([SELECTION_WAND_TYPE, "minecraft:stick"])(
  "leaves %s events unaffected",
  (item) => {
    const e = setup(item);
    e.use();
    const event = { player: e.player, cancel: false };
    engine.handlers.get("interact")?.(event);
    engine.handlers.get("break")?.(event);
    expect(event.cancel).toBe(false);
    expect(e.rotate).not.toHaveBeenCalled();
    expect(e.place).not.toHaveBeenCalled();
  },
);

it("ignores invalid players", () => {
  const e = setup();
  e.player.isValid = false;
  e.use();
  expect(e.rotate).not.toHaveBeenCalled();
});

it("undoes once from a first block tap without itemUse or a menu", () => {
  const e = setup(BUILD_UNDO_TYPE);
  expect(e.interact().cancel).toBe(true);
  expect(e.undo).not.toHaveBeenCalled();
  flush();
  expect(e.undo).toHaveBeenCalledExactlyOnceWith({ playerId: e.id });
  expect(ActionFormData).not.toHaveBeenCalled();
  expect(e.place).not.toHaveBeenCalled();
  expect(e.rotate).not.toHaveBeenCalled();
});

it.each(["itemUse", "blockInteract"] as const)(
  "reports empty Undo history through %s without creating a session",
  (route) => {
    const e = setup(BUILD_UNDO_TYPE, false);
    e.repo.remove(e.id);
    e.pressPasteControl[route](e.player as unknown as Player);
    flush();
    expect(e.undo).toHaveBeenCalledExactlyOnceWith({ playerId: e.id });
    expect(e.feedback.messages).toEqual([
      expect.objectContaining({ message: "nothingToUndo" }),
    ]);
    expect(e.repo.get(e.id)).toBeUndefined();
  },
);

it.each(["itemUse", "blockInteract", "blockInteract,itemUse"])(
  "presses held Build Undo through the test hook using %s",
  (routes) => {
    const e = setup(BUILD_UNDO_TYPE);
    vi.mocked(world.getAllPlayers).mockReturnValue([
      e.player as unknown as Player,
    ]);
    registerTestPress(
      e.pressPasteControl,
      { execute: vi.fn() },
      new DescribeBuild(e.repo, { openPaste: () => [] }),
      {
        forget: vi.fn(),
        last: () => undefined,
        lastMode: () => undefined,
        hints: () => 0,
      },
    );
    engine.handlers.get("script")?.({
      sourceType: "Server",
      id: TEST_PRESS_EVENT,
      message: `${e.id} ${routes}`,
    });
    flush();
    expect(e.undo).toHaveBeenCalledExactlyOnceWith({ playerId: e.id });
    expect(e.feedback.messages).toEqual([
      expect.objectContaining({ message: "nothingToUndo" }),
    ]);
  },
);

it.each([
  ["edit", "busy"],
  ["terrain", "busyTerrain"],
] as const)("preserves busy feedback for Undo (%s)", (run, message) => {
  const e = setup(BUILD_UNDO_TYPE);
  e.session.beginEdit(run);
  e.use();
  expect(e.feedback.messages).toEqual([expect.objectContaining({ message })]);
});
