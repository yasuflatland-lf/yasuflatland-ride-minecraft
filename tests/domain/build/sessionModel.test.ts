import * as fc from "fast-check";
import { expect, it } from "vitest";
import type { Ray } from "../../../src/domain/build/aim/aim";
import { AIR } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import {
  boxWithHeight,
  type CellBox,
  cellBox,
  sameBox,
  sizeOf,
} from "../../../src/domain/build/box";
import {
  borrowedClipboard,
  clipboardOf,
  ownedStructureOf,
} from "../../../src/domain/build/clipboard/clipboard";
import { cornerTaps } from "../../../src/domain/build/flow/taps";
import { selectionOf } from "../../../src/domain/build/selection";
import {
  BuildSession,
  type EditRun,
  isEditRefusal,
} from "../../../src/domain/build/session";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import {
  type StructureHandle,
  structureHandle,
} from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { blockCoordinate, cell } from "../../support/arbitraries";
import { stone } from "../../support/buildValues";

const dimensionId = asDimensionId("minecraft:overworld");

interface Model {
  runningEdit?: EditRun;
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
      expect(session.runningEdit).toBe(model.runningEdit);
      expect(session.isEditing).toBe(model.runningEdit !== undefined);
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

const release = command("release", (s) => {
  if (s.tickMode({ holding: false }) && !s.isInBuildMode) {
    s.leaveBuildMode();
    expect(s.flow.kind).toBe("idle");
    expect(s.clipboard).toBeUndefined();
    expect(s.confirmedBox).toBeUndefined();
  }
});

const editCommands = fc.constantFrom(
  ...(["edit", "terrain"] as const).map((run) =>
    command(`beginEdit(${run})`, (session, model) => {
      expect(session.beginEdit(run)).toBe(
        model.runningEdit ? "busy" : undefined,
      );
      model.runningEdit ??= run;
    }),
  ),
  command("abortEdit", (session, model) => {
    session.abortEdit();
    model.runningEdit = undefined;
  }),
  command("finishEdit", (session, model) => {
    session.finishEdit({ dimensionId, changes: [] }, "irreversible");
    model.runningEdit = undefined;
  }),
);

const actions = fc.constantFrom(
  command("loadStructure", (s) =>
    s.loadStructure(
      borrowedClipboard({
        name: structureHandle("mystructure:marker"),
        size: { x: 3, y: 1, z: 2 },
        front: undefined,
        lift: 0,
      }),
      undefined,
    ),
  ),
  command("settleOtherFront", (s) => {
    const before = s.clipboard;
    expect(s.settleFront(structureHandle("pack:other"), "west")).toBe(false);
    expect(s.clipboard).toBe(before);
  }),
  command("settleFront", (s) => {
    const contents = s.clipboard?.contents;
    expect(s.settleFront(structureHandle("mystructure:marker"), "north")).toBe(
      contents?.kind === "borrowed" && contents.reading,
    );
  }),
  command("confirmLiveHeight", (s) => s.confirmLiveHeight()),
  command("adjustHeight", (s) => s.adjustHeight(OVERWORLD_RANGE)),
  command("openSelectionMenu", (s) => s.openSelectionMenu()),
  command("openBuildMenu", (s) => s.openBuildMenu()),
  command("closeBuildMenu", (s) => s.closeBuildMenu()),
  command("chooseHeighted", (s) => s.chooseHeighted("gable", OVERWORLD_RANGE)),
  command("chooseStairs", (s) => s.chooseStairs("stairs")),
  command("chooseTerrain", (s) =>
    s.chooseTerrain("removeAbove", () => OVERWORLD_RANGE),
  ),
  command("backToAiming", (s) => s.backToAiming()),
  command("stepBack", (s) => s.stepBack()),
  command("resumePasteAim", (s) => s.resumePasteAim()),
  command("rotatePaste", (s) => s.rotatePaste()),
  command("pasted", (s) => s.pasted()),
  command("startNewCopy", (s) => s.startNewCopy()),
  command("clearSelection", (s) => s.clearSelection()),
  command("endPasting", (s) => s.endPasting()),
  command("hold", (s) => s.tickMode({ holding: true })),
  release,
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

// Height edits and terrain confirmation require a footprint inside the copy and terrain limits.
const axis = blockCoordinate(2).map((n) => n + 2);
const near = fc
  .record({ x: axis, y: fc.integer({ min: 64, max: 67 }), z: axis })
  .map(cellOf);
const boxes = fc.tuple(near, near).map(([from, to]) => cellBox(from, to));
const confirmBox = fc.tuple(boxes, fc.boolean()).map(([box, selected]) =>
  command(`confirmBox(${fc.stringify(box)}, selected=${selected})`, (s) => {
    const selection = selectionOf(dimensionId, box, stone);
    if (selected) s.confirmBox(selection, cornerTaps(box));
    else s.confirmBox(selection);
  }),
);

const rays = fc.integer({ min: -10, max: 20 }).map((rise) => ({
  origin: { x: 0, y: 64, z: -10 },
  direction: { x: 0, y: rise / 10, z: 1 },
}));
const aimHeight = rays.map((ray) =>
  command(`aimHeight(${fc.stringify(ray)})`, (s) => {
    if (s.flow.kind === "baseHeight") s.aimHeight(ray, OVERWORLD_RANGE);
  }),
);

const copy = fc.tuple(cell, cell).map(([point1, point2]) =>
  command(
    `completeCopy(${fc.stringify([point1, point2])})`,
    (session, model) => {
      const selection = selectionOf(
        dimensionId,
        cellBox(point1, point2),
        stone,
      );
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
const commands = fc.commands(
  [
    actions,
    actions,
    taps,
    confirmBox,
    aimHeight,
    copy,
    snapshot,
    edit,
    editCommands,
    editCommands,
  ],
  {
    maxCommands: 30,
    size: "max",
  },
);

it("clears the filled row on release after Stairs, Cancel and Build Undo", () => {
  const real = new BuildSession(asPlayerId("builder"));
  const model: Model = { created: [], released: new Set(), consumed: [] };
  const from = cellOf({ x: 0, y: 64, z: 0 });
  const to = cellOf({ x: 3, y: 64, z: 0 });
  const selection = selectionOf(dimensionId, cellBox(from, to), stone);
  real.confirmBox(selection, { from, to });
  expect(real.chooseStairs("stairs")).toBeUndefined();
  expect(real.backToAiming()).toBe(true);
  expect(real.stepBack()).toBe("start");
  expect(real.confirmedBox).toBe(selection);
  fc.modelRun(
    () => ({ model, real }),
    Array(BUILD_SPEC.modeLeaveTicks).fill(release),
  );
  expect(real.isInBuildMode).toBe(false);
});

const heightEdits = fc.array(fc.oneof(rays, fc.constant("adjust" as const)));

function editHeight(box: CellBox, steps: Array<Ray | "adjust">) {
  const session = new BuildSession(asPlayerId("builder"));
  session.confirmBox(selectionOf(dimensionId, box, stone), cornerTaps(box));
  fc.pre(session.adjustHeight(OVERWORLD_RANGE));
  for (const step of steps) {
    if (step === "adjust") session.adjustHeight(OVERWORLD_RANGE);
    else session.aimHeight(step, OVERWORLD_RANGE);
  }
  return session;
}

it("shares the confirmed selection after live or tapped height confirmation", async () => {
  await fc.assert(
    fc.property(boxes, heightEdits, fc.boolean(), (box, steps, live) => {
      const session = editHeight(box, steps);
      const flow = session.flow;
      if (flow.kind !== "baseHeight") throw new Error("Expected height aiming");
      const height = live ? flow.liveHeight : sizeOf(box).y;
      if (live) session.confirmLiveHeight();
      else session.confirmTappedSpan(OVERWORLD_RANGE);
      const selected = session.flow;
      if (selected.kind !== "selected") throw new Error("Expected a selection");
      expect(session.confirmedBox).toBe(selected.selection);
      expect(session.confirmedBox?.box).toEqual(boxWithHeight(box, height));
    }),
  );
});

it("keeps the original Copy bounds when cancelling a height edit", async () => {
  await fc.assert(
    fc.property(boxes, heightEdits, (box, steps) => {
      const session = editHeight(box, steps);
      const original = session.confirmedBox;
      session.backToAiming();
      expect(session.confirmedBox).toBe(original);
      expect(session.confirmedBox?.box).toEqual(box);
    }),
  );
});

function tapFreshEndpoint(session: BuildSession, box: CellBox) {
  session.chooseTerrain("removeAbove", () => OVERWORLD_RANGE);
  session.backToAiming();
  expect(session.flow.kind).toBe("point1");
  const end = cellOf({ x: box.max.x + 1, y: box.min.y, z: box.max.z + 1 });
  session.tapAir(end, OVERWORLD_RANGE);
  return end;
}

it("keeps the original Copy bounds after confirming a fresh endpoint", async () => {
  await fc.assert(
    fc.property(boxes, fc.boolean(), (box, live) => {
      const session = new BuildSession(asPlayerId("builder"));
      const selection = selectionOf(dimensionId, box, stone);
      session.confirmBox(selection, cornerTaps(box));
      const end = tapFreshEndpoint(session, box);
      expect(session.flow).toMatchObject({
        kind: "baseHeight",
        freshEnd: true,
      });
      if (live) session.confirmLiveHeight();
      else session.confirmTappedSpan(OVERWORLD_RANGE);
      expect(session.flow).toMatchObject({
        kind: "selected",
        taps: { from: box.min, to: end },
      });
      expect(session.confirmedBox).toBe(selection);
    }),
  );
});

it("keeps the confirmed box after editing the height of a different selection", async () => {
  await fc.assert(
    fc.property(boxes, fc.boolean(), (box, live) => {
      const session = new BuildSession(asPlayerId("builder"));
      const confirmed = selectionOf(dimensionId, box, stone);
      session.confirmBox(confirmed, cornerTaps(box));
      tapFreshEndpoint(session, box);
      expect(session.confirmLiveHeight()).toBe(true);
      const flow = session.flow;
      if (flow.kind !== "selected") throw new Error("Expected a selection");
      expect(session.confirmedBox).toBe(confirmed);
      expect(sameBox(flow.selection.box, confirmed.box)).toBe(false);

      expect(session.adjustHeight(OVERWORLD_RANGE)).toBe(true);
      const accepted = live
        ? session.confirmLiveHeight()
        : session.confirmTappedSpan(OVERWORLD_RANGE);
      expect(accepted).toBe(true);
      expect(session.confirmedBox).toBe(confirmed);
    }),
  );
});

it("keeps paste aiming, undo depth and structure ownership consistent across session commands", async () => {
  await fc.assert(
    fc.property(commands, (sequence) => {
      const model: Model = { created: [], released: new Set(), consumed: [] };
      const session = new BuildSession(asPlayerId("builder"));
      fc.modelRun(() => ({ model, real: session }), sequence);

      if (session.isEditing) {
        session.finishEdit({ dimensionId, changes: [] }, "irreversible");
        model.runningEdit = undefined;
      }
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
      expect(session.runningEdit).toBe(model.runningEdit);
      expect(session.isEditing).toBe(model.runningEdit !== undefined);
      drain(model, session);
      expect([...model.released, ...model.consumed].sort()).toEqual(
        model.created.sort(),
      );
    }),
    { numRuns: 1_000 },
  );
});
