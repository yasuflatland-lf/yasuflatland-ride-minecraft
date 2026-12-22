import * as fc from "fast-check";
import { expect, it } from "vitest";
import { AIR, blockStateOf } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { boxOf, cellBox } from "../../../src/domain/build/box";
import {
  borrowedClipboard,
  clipboardOf,
  ownedStructureOf,
} from "../../../src/domain/build/clipboard/clipboard";
import { selectionOf } from "../../../src/domain/build/selection";
import { BuildSession, isEditRefusal } from "../../../src/domain/build/session";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import {
  type StructureHandle,
  structureHandle,
} from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";

const dimensionId = asDimensionId("minecraft:overworld");
const stone = blockStateOf("minecraft:stone");
const axis = fc.integer({ min: 0, max: 4 });
const cell = fc
  .record({ x: axis, y: fc.integer({ min: 64, max: 67 }), z: axis })
  .map(cellOf);

interface Model {
  created: StructureHandle[];
  released: Set<StructureHandle>;
  consumed: StructureHandle[];
}

function freshHandle(model: Model) {
  const handle = structureHandle(`structure-${model.created.length}`);
  model.created.push(handle);
  return handle;
}

function drain(model: Model, session: BuildSession) {
  for (const handle of session.drainReleased()) {
    expect(model.released.has(handle)).toBe(false);
    model.released.add(handle);
  }
}

function undoAndDiscard(session: BuildSession, model: Model) {
  const entry = session.takeUndo();
  if (isEditRefusal(entry)) return false;
  if (entry.kind === "snapshot") model.consumed.push(entry.snapshot.handle);
  return true;
}

function command(
  name: string,
  apply: (session: BuildSession, model: Model) => void,
): fc.Command<Model, BuildSession> {
  return {
    check: () => true,
    toString: () => name,
    run(model, session) {
      apply(session, model);
      drain(model, session);
      if (session.flow.kind !== "idle")
        expect(session.isInBuildMode).toBe(true);
      if (session.flow.kind === "pasteAim")
        expect(session.clipboard).toBeDefined();
      const current = ownedStructureOf(session.clipboard);
      if (current !== undefined)
        expect(model.released.has(current)).toBe(false);
    },
  };
}

const actions = fc.constantFrom(
  command("loadStructure", (s) =>
    s.loadStructure(
      borrowedClipboard({
        name: structureHandle("mystructure:marker"),
        size: { x: 3, y: 1, z: 2 },
        front: "south",
        lift: 0,
      }),
    ),
  ),
  command("confirmLiveHeight", (s) => s.confirmLiveHeight()),
  command("adjustHeight", (s) => s.adjustHeight(OVERWORLD_RANGE)),
  command("openSelectionMenu", (s) => s.openSelectionMenu()),
  command("openBuildMenu", (s) => s.openBuildMenu()),
  command("closeBuildMenu", (s) => s.closeBuildMenu()),
  command("chooseHeighted", (s) => s.chooseHeighted("gable", OVERWORLD_RANGE)),
  command("chooseStairs", (s) => s.chooseStairs("stairs")),
  command("chooseTerrain", (s) => s.chooseTerrain("removeAbove")),
  command("backToAiming", (s) => s.backToAiming()),
  command("stepBack", (s) => s.stepBack()),
  command("resumePasteAim", (s) => s.resumePasteAim()),
  command("rotatePaste", (s) => s.rotatePaste()),
  command("pasted", (s) => s.pasted()),
  command("startNewCopy", (s) => s.startNewCopy()),
  command("clearSelection", (s) => s.clearSelection()),
  command("endPasting", (s) => s.endPasting()),
  command("hold", (s) => s.tickMode({ holding: true })),
  command("release", (s) => {
    if (s.tickMode({ holding: false }) && !s.isInBuildMode) s.leaveBuildMode();
  }),
  command("undoAndDiscard", undoAndDiscard),
  command("undoAndPutBack", (s) => {
    const entry = s.takeUndo();
    if (!isEditRefusal(entry)) s.putBackUndo(entry);
  }),
);

const taps = fc.oneof(
  cell.map((c) =>
    command(`tapBlock(${fc.stringify(c)})`, (s) =>
      s.tapBlock(dimensionId, c, stone, OVERWORLD_RANGE),
    ),
  ),
  cell.map((c) =>
    command(`tapAir(${fc.stringify(c)})`, (s) => s.tapAir(c, OVERWORLD_RANGE)),
  ),
  cell.map((c) =>
    command(`tapPaste(${fc.stringify(c)})`, (s) =>
      s.tapPaste(blockTapOf(dimensionId, c, "up"), 20, "east"),
    ),
  ),
  cell.map((c) =>
    command(`tapStairGoal(${fc.stringify(c)})`, (s) =>
      s.tapStairGoal(blockTapOf(dimensionId, c, "up"), 20),
    ),
  ),
);

const copy = fc.tuple(cell, cell).map(([point1, point2]) =>
  command(
    `completeCopy(${fc.stringify([point1, point2])})`,
    (session, model) => {
      const selection = selectionOf(dimensionId, boxOf(point1, point2), stone);
      session.completeCopy(
        selection,
        clipboardOf({
          selection,
          facing: "east",
          point1,
          handle: freshHandle(model),
        }),
      );
    },
  ),
);

const snapshot = cell.map((c) =>
  command(`recordSnapshot(${fc.stringify(c)})`, (session, model) => {
    session.recordSnapshot({
      dimensionId,
      box: cellBox(c, c),
      handle: freshHandle(model),
    });
  }),
);

const edit = cell.map((c) =>
  command(`cellEdit(${fc.stringify(c)})`, (session) => {
    if (session.beginEdit() === undefined)
      session.finishEdit(
        { dimensionId, changes: [{ cell: c, before: AIR, after: stone }] },
        "undoable",
      );
  }),
);

// Give edits enough weight to exercise eviction within 30 commands.
const commands = fc.commands([actions, actions, taps, copy, snapshot, edit], {
  maxCommands: 30,
  size: "max",
});

it("keeps paste aiming, undo depth and structure ownership consistent across session commands", async () => {
  await fc.assert(
    fc.property(commands, (sequence) => {
      const model: Model = { created: [], released: new Set(), consumed: [] };
      const session = new BuildSession(asPlayerId("builder"));
      fc.modelRun(() => ({ model, real: session }), sequence);

      if (session.isEditing)
        session.finishEdit({ dimensionId, changes: [] }, "irreversible");
      let depth = 0;
      while (undoAndDiscard(session, model)) {
        depth++;
        expect(depth).toBeLessThanOrEqual(BUILD_SPEC.undoDepth);
      }

      session.leaveBuildMode();
      expect(session.flow.kind).toBe("idle");
      expect(session.clipboard).toBeUndefined();
      expect(session.confirmedBox).toBeUndefined();
      session.clearHistory();
      drain(model, session);
      expect([...model.released, ...model.consumed].sort()).toEqual(
        model.created.sort(),
      );
    }),
    { numRuns: 1_000 },
  );
});
