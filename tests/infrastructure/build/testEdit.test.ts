import { ScriptEventSource, system, world } from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { EndBuildSession } from "../../../src/application/build/endBuildSession";
import { HidePreview } from "../../../src/application/build/hidePreview";
import { LiftPlacement } from "../../../src/application/build/liftPlacement";
import { LoadStructure } from "../../../src/application/build/loadStructure";
import { MenuChoices } from "../../../src/application/build/menuChoices";
import { PressGaps } from "../../../src/application/build/pressGaps";
import { ResolvePasteTarget } from "../../../src/application/build/resolvePasteTarget";
import { ShowPreview } from "../../../src/application/build/showPreview";
import { SurveyStructures } from "../../../src/application/build/surveyStructures";
import { aimedHeight } from "../../../src/domain/build/aim/height";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { volumeOf } from "../../../src/domain/build/volume/geometry";
import { cellOf } from "../../../src/domain/shared/cells";
import {
  asDimensionId,
  asPlayerId,
  type PlayerId,
} from "../../../src/domain/shared/ids";
import {
  type AimOverride,
  BedrockAimReader,
} from "../../../src/infrastructure/build/bedrock/bedrockAimReader";
import { BedrockFeedback } from "../../../src/infrastructure/build/bedrock/bedrockFeedback";
import { DescribeBuild } from "../../../src/infrastructure/build/testHooks/describeBuild";
import {
  TEST_EDIT_EVENT,
  TEST_RESULT_EVENT,
} from "../../../src/infrastructure/build/testHooks/identifiers";
import { layerRay } from "../../../src/infrastructure/build/testHooks/layerRay";
import { recordMessages } from "../../../src/infrastructure/build/testHooks/recordMessages";
import { TestAimReader } from "../../../src/infrastructure/build/testHooks/testAim";
import { registerTestEdit } from "../../../src/infrastructure/build/testHooks/testEdit";
import {
  FakeGroundProbe,
  FakeSessions,
  FakeWorld,
  fakePlacerMemory,
  fakeSyncTapTarget,
} from "../../application/build/fakes";
import {
  endpoint,
  menuCasesFor,
  menuUi,
  selected,
} from "../../application/build/fakes/menuChoices";
import { FakeStructureStore } from "../../application/build/fakes/structureStore";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { structureClipboard } from "../../support/buildClipboard";
import { chooseHeightedFlow } from "../../support/buildSelection";
import {
  aimLiveHeight,
  enterHeightStep,
  holdClipboard,
  selectBetween,
} from "../../support/buildSession";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

beforeEach(() => {
  resetFakeBedrock();
  fakeBedrock.tick = 1;
});
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule({
    Direction: {},
    MolangVariableMap: class {
      setColorRGB() {}
    },
    InputMode: { Touch: "Touch" },
  }),
);

function setup() {
  vi.mocked(world.getEntity).mockReset();
  const feedback = new BedrockFeedback();
  return { feedback, messages: recordMessages(feedback) };
}

const spot = {
  dimensionId: asDimensionId("minecraft:overworld"),
  cell: cellOf({ x: 10, y: 64, z: 10 }),
  facing: "west",
} as const;
const stand = { standOf: () => spot };
const player = asPlayerId("player");
const other = asPlayerId("other");

it("records only the latest message per player", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom("undoDonePartial", "undoDone", "building"),
      fc.nat(),
      fc.nat(),
      (message, count, skippedCount) => {
        const { feedback, messages } = setup();
        const material = blockStateOf("minecraft:oak_log", {
          pillar_axis: "x",
        });
        expect(messages.last(player)).toBeUndefined();
        feedback.showMessage(player, { message: "editDone", count: 12 });
        feedback.showMessage(other, { message: "copied", count: 7 });
        feedback.showMessage(
          player,
          message === "building"
            ? { message, material }
            : message === "undoDone"
              ? { message, count }
              : { message, count, skippedCount },
        );
        expect(messages.last(player)).toEqual({
          message,
          count: message === "building" ? undefined : count,
          skippedCount:
            message === "undoDonePartial" ? skippedCount : undefined,
        });
        expect(messages.last(other)).toEqual({
          message: "copied",
          count: 7,
          skippedCount: undefined,
        });
        feedback.showMessage(player, { message: "selectionCleared" });
        expect(messages.last(player)).toEqual({
          message: "selectionCleared",
          count: undefined,
          skippedCount: undefined,
        });
      },
    ),
  );
});

it("counts undo hints per player and forgets only that player's records", () => {
  for (let count = 1; count <= 20; count++) {
    const { feedback, messages } = setup();
    expect(messages.hints(player)).toBe(0);
    feedback.showMessage(player, {
      message: "undoDonePartial",
      count: 3,
      skippedCount: 2,
    });
    feedback.showMessage(other, { message: "undoDone", count: 4 });
    feedback.showUndoHint(other);
    for (let i = 0; i < count; i++) feedback.showUndoHint(player);
    expect(messages.hints(player)).toBe(count);
    expect(messages.hints(other)).toBe(1);
    messages.forget(player);
    expect(messages.last(player)).toBeUndefined();
    expect(messages.hints(player)).toBe(0);
    expect(messages.last(other)?.message).toBe("undoDone");
    expect(messages.hints(other)).toBe(1);
    feedback.showUndoHint(player);
    expect(messages.hints(player)).toBe(1);
  }
});

function snapshotHook() {
  const structures = new FakeStructureStore();
  const repo = new FakeSessions(structures);
  const { feedback, messages } = setup();
  vi.mocked(system.sendScriptEvent).mockClear();
  const builder = {
    id: "player",
    name: "Alex",
    typeId: "minecraft:player",
    isValid: true,
    dimension: {
      id: "minecraft:overworld",
      heightRange: { min: OVERWORLD_RANGE.minY, max: OVERWORLD_RANGE.maxY + 1 },
    },
    inputInfo: { lastInputModeUsed: "KeyboardAndMouse" },
    getHeadLocation: () => ({ x: 0, y: 5, z: 0 }),
    getViewDirection: () => ({ x: 1, y: 0, z: 0 }),
    getBlockFromViewDirection: () => undefined,
    onScreenDisplay: { setActionBar: vi.fn() },
    spawnParticle: vi.fn(),
  } as unknown as ReturnType<typeof world.getAllPlayers>[number];
  vi.mocked(world.getAllPlayers).mockReturnValue([builder]);
  vi.mocked(world.getEntity).mockReturnValue(builder);
  const overrides = new Map<PlayerId, AimOverride>();
  const aim = new BedrockAimReader(overrides);
  const preview = new ShowPreview(
    repo,
    feedback,
    aim,
    new ResolvePasteTarget(repo, new FakeGroundProbe()),
    fakeSyncTapTarget(),
    new FakeWorld(),
    { execute: () => "none" },
  );
  const undo = vi.fn(() => ({}));
  const undoItem = vi.fn(() => "stepped" as const);
  type Args = Parameters<typeof registerTestEdit>;
  const memory = fakePlacerMemory();
  const survey = new SurveyStructures(repo, { open: () => undefined });
  const choices = new MenuChoices(
    repo,
    menuCasesFor(repo, new FakeWorld(), memory),
    {
      blocks: new FakeWorld(),
      feedback,
      ...menuUi(),
    },
  );
  registerTestEdit(
    choices,
    { execute: undo } as unknown as Args[1],
    { execute: undoItem } as unknown as Args[2],
    new DescribeBuild(repo, choices),
    messages,
    repo,
    new EndBuildSession(repo, new HidePreview([]), new PressGaps()),
    structures,
    new LoadStructure(
      repo,
      {
        find: (name) => ({
          name: structureHandle(`mystructure:${name}`),
          size: { x: 3, y: 1, z: 2 },
        }),
      },
      memory,
      feedback,
      stand,
      survey,
    ),
    new LiftPlacement(repo, memory, feedback),
    stand,
    { loadedCount: () => 17 },
    { aim: new TestAimReader(overrides), preview },
  );
  const callback = vi
    .mocked(system.afterEvents.scriptEventReceive.subscribe)
    .mock.calls.at(-1)?.[0];
  if (!callback) throw new Error("Missing test-edit subscription");
  const send = (command: string) =>
    callback({
      sourceType: ScriptEventSource.Server,
      id: TEST_EDIT_EVENT,
      message: `player ${command}`,
    } as Parameters<typeof callback>[0]);
  return {
    repo,
    structures,
    memory,
    send,
    survey,
    feedback,
    messages,
    aim,
    undo,
    undoItem,
  };
}

it("aims an unlocked gable at layer 3 and leaves locked and base heights alone", () => {
  const { repo, send } = snapshotHook();
  const session = repo.getOrCreate(player);
  selectBetween(session, { ...endpoint.taps, ...endpoint.start });
  enterHeightStep(session, "gable");
  send("height 3");
  expect(session.flow).toMatchObject({ kind: "heightStep", liveHeight: 3 });

  for (const kind of ["cylinder", "baseHeight"] as const) {
    session.clearSelection();
    const corners = { ...endpoint.taps, ...endpoint.start };
    if (kind === "cylinder") {
      selectBetween(session, corners);
      enterHeightStep(session, kind);
    } else aimLiveHeight(session, { ...corners, height: 1 });
    const flow = session.flow;
    send("height 3");
    expect(session.flow).toBe(flow);
  }
});

it("aims at every valid stepped roof layer", async () => {
  const coordinate = fc.integer({ min: -10000, max: 10000 });
  const span = fc.integer({ min: 1, max: 100 });
  const roof = fc
    .record({
      x: coordinate,
      y: fc.integer({ min: OVERWORLD_RANGE.minY, max: OVERWORLD_RANGE.maxY }),
      z: coordinate,
      dx: span,
      dz: span,
      kind: fc.constantFrom("gable" as const, "hip" as const),
    })
    .chain(({ x, y, z, dx, dz, kind }) => {
      const selection = selected(
        cellOf({ x, y, z }),
        cellOf({ x: x + dx, y, z: z + dz }),
      );
      const flow = chooseHeightedFlow(selection, kind);
      const max = volumeOf(kind).maxHeight(flow.base, OVERWORLD_RANGE);
      return fc.tuple(fc.constant(flow), fc.integer({ min: 1, max }));
    });
  await fc.assert(
    fc.property(roof, ([flow, height]) => {
      expect(
        aimedHeight(flow, layerRay(flow.base, height), OVERWORLD_RANGE),
      ).toBe(height);
    }),
  );
});

it("applies an offered paste menu command and reports it in the reply", () => {
  const e = snapshotHook();
  const session = e.repo.getOrCreate(player);
  holdClipboard(
    session,
    endpoint.selection,
    structureClipboard(endpoint.selection.box, () => endpoint.start.material),
  );
  e.send("menu paste endPaste");
  expect(session.flow).toEqual({ kind: "idle" });
  expect(
    JSON.parse(
      vi.mocked(system.sendScriptEvent).mock.calls.at(-1)?.[1] ?? "{}",
    ),
  ).toMatchObject({ offered: true });
});

it("offers placer menu commands only for a borrowed clipboard", () => {
  const e = snapshotHook();
  const session = e.repo.getOrCreate(player);
  const choose = (entry: string) => {
    vi.mocked(system.sendScriptEvent).mockClear();
    e.send(`menu placer ${entry}`);
    return JSON.parse(
      vi.mocked(system.sendScriptEvent).mock.calls.at(-1)?.[1] ?? "{}",
    );
  };

  e.send("placer marker");
  e.survey.step();
  expect(e.memory.noteTyped).not.toHaveBeenCalled();
  expect(session.clipboard?.placement).toMatchObject({ lift: 0 });
  expect(choose("raise")).toMatchObject({ offered: true });
  expect(session.clipboard?.placement).toMatchObject({ lift: 1 });
  expect(choose("endPaste")).toMatchObject({ offered: true });
  expect(session.flow).toEqual({ kind: "idle" });

  holdClipboard(
    session,
    endpoint.selection,
    structureClipboard(endpoint.selection.box, () => endpoint.start.material),
  );
  expect(choose("endPaste")).toMatchObject({ offered: false });
  expect(session.flow.kind).toBe("pasteAim");
});

it("replies to a dismissed shape menu command with no entry", () => {
  const e = snapshotHook();
  e.send("menu shape");
  expect(
    JSON.parse(
      vi.mocked(system.sendScriptEvent).mock.calls.at(-1)?.[1] ?? "{}",
    ),
  ).toMatchObject({ offered: false });
});

it("routes undoitem to the item use case and undo to edit history", () => {
  const e = snapshotHook();
  e.send("undoitem");
  expect(e.undoItem).toHaveBeenCalledExactlyOnceWith({ playerId: player });
  expect(e.undo).not.toHaveBeenCalled();
  e.send("undo");
  expect(e.undo).toHaveBeenCalledExactlyOnceWith({ playerId: player });
  expect(e.undoItem).toHaveBeenCalledTimes(1);
});

it.each(["1 2 3 4 5 6", "1 2 3 4 5 6 north"])(
  "uses corner placement for structure %s",
  (args) => {
    const e = snapshotHook();
    e.send(`structure ${args}`);
    expect(e.repo.get(player)?.clipboard?.placement.kind).toBe("corner");
  },
);

it.each([
  ["front", 0],
  ["front -2", -2],
  ["front 7", 7],
] as const)("captures a structure with %s", (args, lift) => {
  const e = snapshotHook();
  e.send(`structure 1 2 3 4 5 6 north ${args}`);
  expect(e.repo.get(player)?.flow).toMatchObject({ spot });
  expect(e.repo.get(player)?.clipboard).toMatchObject({
    facing: "north",
    placement: { kind: "front", lift },
  });
});

it.each([
  "north invalid",
  "north front 1.5",
  "north front invalid",
  "invalid front",
])("rejects structure arguments %s before capture", (args) => {
  const e = snapshotHook();
  e.send(`structure 1 2 3 4 5 6 ${args}`);
  expect(e.structures.calls).toEqual([]);
  expect(system.sendScriptEvent).toHaveBeenCalledWith(
    TEST_RESULT_EVENT,
    expect.stringContaining("Invalid structure facing"),
  );
});

it("captures normalized snapshot corners in the player's dimension and discards only evicted handles", () => {
  const e = snapshotHook();
  e.send("snapshot 3 4 5 1 2 3");
  const dimensionId = asDimensionId("minecraft:overworld");
  const box = { min: { x: 1, y: 2, z: 3 }, max: { x: 3, y: 4, z: 5 } };
  expect(e.structures.calls).toEqual([
    { kind: "capture", dimensionId, box, ownerId: player, mode: "exact" },
  ]);
  const first = [...e.structures.live][0];
  for (let i = 1; i < BUILD_SPEC.undoDepth; i++) {
    e.send("snapshot 1 2 3 3 4 5");
    expect(
      e.structures.calls.filter((call) => call.kind === "discard"),
    ).toEqual([]);
  }
  e.send("snapshot 1 2 3 3 4 5");
  expect(e.structures.calls.at(-1)).toEqual({ kind: "discard", handle: first });
  expect(e.structures.live.size).toBe(BUILD_SPEC.undoDepth);
  for (const handle of [...e.structures.live].reverse())
    expect(e.repo.getOrCreate(player).takeUndo()).toEqual({
      kind: "snapshot",
      snapshot: { dimensionId, box, handle },
    });
  expect(e.repo.getOrCreate(player).takeUndo()).toBe("nothingToUndo");
  expect(system.sendScriptEvent).toHaveBeenCalledWith(
    TEST_RESULT_EVENT,
    expect.stringContaining('"player":"Alex"'),
  );
});

it.each(["tooLarge", "unreadable"] as const)(
  "reports %s capture refusal and retains history",
  (reason) => {
    const e = snapshotHook();
    e.send("snapshot 1 2 3 3 4 5");
    const original = [...e.structures.live][0];
    e.structures.captureRefusal = reason;
    e.send("snapshot 1 2 3 3 4 5");
    expect(system.sendScriptEvent).toHaveBeenLastCalledWith(
      TEST_RESULT_EVENT,
      JSON.stringify({
        player: "Alex",
        error: `Snapshot capture refused: ${reason}`,
      }),
    );
    if (!original) throw new Error("Missing original handle");
    expect(e.structures.live.has(original)).toBe(true);
    expect(e.structures.calls.map((call) => call.kind)).toEqual([
      "capture",
      "capture",
    ]);
    expect(e.repo.getOrCreate(player).hasHistory).toBe(true);
  },
);

it.each([
  "snapshot 1 2 3 4 5",
  "snapshot 1 2 3 4 5 6.5",
  "snapshot 1 2 3 4 5 invalid",
])("ignores malformed command %s", (command) => {
  const e = snapshotHook();
  e.send(command);
  expect(e.structures.calls).toEqual([]);
  expect(e.repo.get(player)).toBeUndefined();
  expect(system.sendScriptEvent).not.toHaveBeenCalled();
});

it("records the last mode independently per player and clears it on forget", () => {
  for (const degrees of [0, 90, 180, 270] as const) {
    const { feedback, messages } = setup();
    const mode = {
      kind: "pasteReady" as const,
      size: { x: 2, y: 3, z: 4 },
      blockCount: 24,
      degrees,
    };
    expect(messages.lastMode(player)).toBeUndefined();
    feedback.showMode(other, { ...mode, degrees: 90 });
    feedback.showMode(player, mode);
    expect(messages.lastMode(player)).toEqual(mode);
    expect(messages.lastMode(other)).toEqual({ ...mode, degrees: 90 });
    messages.forget(player);
    expect(messages.lastMode(player)).toBeUndefined();
    expect(messages.lastMode(other)).toEqual({ ...mode, degrees: 90 });
  }
});

it.each(["pasteReady", "pasteAimed"] as const)(
  "reports the rotation for %s in state",
  (kind) => {
    const e = snapshotHook();
    e.feedback.showMode(player, {
      kind,
      size: { x: 1, y: 2, z: 3 },
      blockCount: 6,
      degrees: 270,
    });
    e.send("state");
    expect(
      JSON.parse(
        vi.mocked(system.sendScriptEvent).mock.calls.at(-1)?.[1] ?? "{}",
      ),
    ).toMatchObject({ pasteReadyDegrees: 270 });
    expect(e.messages.lastMode(player)).toMatchObject({ kind, degrees: 270 });
  },
);

it("keeps the HUD turn until a block tap despite changes in the facing override", () => {
  const e = snapshotHook();
  e.send("structure 0 0 0 1 1 1 east");
  for (let i = 0; i < BUILD_SPEC.modeEnterTicks; i++)
    e.repo.getOrCreate(player).tickMode({ holding: true });
  for (const facing of ["east", "south", "west", "north"]) {
    e.send(`aim ${facing}`);
    expect(
      JSON.parse(
        vi.mocked(system.sendScriptEvent).mock.calls.at(-1)?.[1] ?? "{}",
      ),
    ).toMatchObject({ pasteReadyDegrees: 0 });
  }
  vi.mocked(system.sendScriptEvent).mockClear();
  e.send("aim invalid");
  expect(system.sendScriptEvent).not.toHaveBeenCalled();
  e.send("aim clear");
  expect(e.messages.lastMode(player)).toMatchObject({ degrees: 0 });
  expect(e.aim.aim(player)?.ray.direction).toEqual({ x: 1, y: 0, z: 0 });
});

it("reports the borrowed structure HUD through state", () => {
  const e = snapshotHook();
  e.send("placer marker");
  e.survey.step();
  e.send("lift 2");
  e.send("lift 1");
  e.send("lift 1");
  e.send("lift -1");
  e.send("state");
  expect(
    JSON.parse(
      vi.mocked(system.sendScriptEvent).mock.calls.at(-1)?.[1] ?? "{}",
    ),
  ).toMatchObject({
    ghosts: 17,
    front: "south",
    lift: 1,
    placeMode: {
      kind: "placeShown",
      name: "mystructure:marker",
      size: { x: 3, y: 1, z: 2 },
    },
  });
});

it("reports the shown structure without rotation in state", () => {
  const e = snapshotHook();
  const placeMode = {
    kind: "placeShown",
    name: "mystructure:marker",
    size: { x: 3, y: 1, z: 2 },
  } as const;
  e.feedback.showMode(player, placeMode);
  e.send("state");
  const reply = JSON.parse(
    vi.mocked(system.sendScriptEvent).mock.calls.at(-1)?.[1] ?? "{}",
  );
  expect(reply.placeMode).toEqual(placeMode);
  expect(reply).not.toHaveProperty("pasteReadyDegrees");
});
