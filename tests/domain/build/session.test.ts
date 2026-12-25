import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { AIR, blockStateOf } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { boxOf, boxWithHeight } from "../../../src/domain/build/box";
import {
  borrowedClipboard,
  clipboardOf,
  frontOf,
  liftOf,
} from "../../../src/domain/build/clipboard/clipboard";
import type { EditRecord } from "../../../src/domain/build/edit/change";
import { shapeMenu } from "../../../src/domain/build/flow/menu";
import { cornerTaps } from "../../../src/domain/build/flow/taps";
import {
  EMPTY_HISTORY,
  takeLast,
  type UndoEntry,
  type UndoHistory,
  withEntry,
} from "../../../src/domain/build/history/history";
import {
  NO_TURN,
  nextQuarterTurn,
} from "../../../src/domain/build/rotation/quarterTurn";
import { planRotationAboutCenter } from "../../../src/domain/build/rotation/rotateBox";
import {
  selectionHeightLimit,
  selectionOf,
} from "../../../src/domain/build/selection";
import { BuildSession } from "../../../src/domain/build/session";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import {
  type StructureHandle,
  structureHandle,
} from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { cell, cellIn } from "../../support/arbitraries";
import {
  holdClipboard,
  structureClipboard,
} from "../../support/buildClipboard";
import { tappedSelection } from "../../support/buildSelection";
import {
  aimLiveHeight,
  holdClipboard as copyToClipboard,
  enterHeightStep,
  enterStairContents,
  enterTerrainConfirm,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { undoRecord } from "../../support/undoRecord";

const dim = asDimensionId("minecraft:overworld");
const stone = blockStateOf("minecraft:stone", {});

const recordAt = (x: number): EditRecord => ({
  dimensionId: dim,
  changes: [{ cell: cellOf({ x, y: 0, z: 0 }), before: AIR, after: stone }],
});
const recordArb = fc.integer({ min: 1, max: 50 }).map(recordAt);
const cells = (record: EditRecord): UndoEntry => ({ kind: "cells", record });
const handleOf = (n: number) => `h${n}` as StructureHandle;
const snapshotAt = (n: number): UndoEntry => ({
  kind: "snapshot",
  snapshot: {
    dimensionId: dim,
    box: boxOf(cellOf({ x: 0, y: 0, z: 0 }), cellOf({ x: 1, y: 1, z: 1 })),
    handle: handleOf(n),
  },
});

describe("build session helpers", () => {
  const from = cellOf({ x: 0, y: 10, z: 0 });
  const to = cellOf({ x: 4, y: 10, z: 4 });
  const corners = { dimensionId: dim, from, to, material: stone };
  const builder = () => new BuildSession(asPlayerId("builder"));

  const borrowed = borrowedClipboard({
    name: structureHandle("mystructure:house"),
    size: { x: 3, y: 1, z: 2 },
    front: "south",
    lift: 0,
  });

  it("changes the borrowed front before a tap and preserves manual turn after locking", () => {
    const s = builder();
    s.loadStructure(borrowed);
    s.rotatePaste();
    expect(s.clipboard && frontOf(s.clipboard)).toBe("east");
    s.tapPaste(blockTapOf(dim, from, "up"), 20, "west");
    const before = s.pasteTurn;
    s.rotatePaste();
    expect(s.pasteTurn).toBe(nextQuarterTurn(before));
    expect(s.flow).toMatchObject({ manualTurn: 0 });
  });
  it("only lifts borrowed aims and stops at both limits", () => {
    const s = builder();
    copyOwned(s, 1);
    expect(s.liftPaste(1)).toBe(false);
    s.loadStructure(borrowed);
    for (let i = 0; i < 65; i++) expect(s.liftPaste(1)).toBe(true);
    expect(s.clipboard && liftOf(s.clipboard)).toBe(64);
    for (let i = 0; i < 129; i++) s.liftPaste(-1);
    expect(s.clipboard && liftOf(s.clipboard)).toBe(-64);
    s.startNewCopy();
    expect(s.liftPaste(1)).toBe(false);
  });
  const sourceSelection = selectionOf(dim, boxOf(from, to), stone);
  function copyOwned(session: BuildSession, n: number) {
    session.completeCopy(
      sourceSelection,
      clipboardOf({
        selection: sourceSelection,
        handle: handleOf(n),
        facing: "north",
      }),
    );
  }
  it.each(["idle", "point1", "selected", "pasteAim"])(
    "loads a fresh borrowed aim from %s",
    (kind) => {
      const s = builder();
      if (kind === "point1")
        startAt(s, { dimensionId: dim, cell: from, material: stone });
      if (kind === "selected") selectBetween(s, corners);
      if (kind === "pasteAim") {
        copyOwned(s, 1);
        s.rotatePaste();
        s.tapPaste(blockTapOf(dim, from, "up"), 20, "east");
      }
      expect(s.flow.kind).toBe(kind);
      expect(s.loadStructure(borrowed)).toBe("loaded");
      expect(s.flow).toEqual({ kind: "pasteAim", manualTurn: 0 });
      expect(s.clipboard).toBe(borrowed);
      expect(s.confirmedBox).toBeUndefined();
      expect(s.drainReleased()).toEqual(
        kind === "pasteAim" ? [handleOf(1)] : [],
      );
    },
  );
  it("preserves the session while editing", () => {
    const s = builder();
    copyOwned(s, 1);
    s.beginEdit();
    const { flow, clipboard, confirmedBox } = s;
    expect(s.loadStructure(borrowed)).toBe("busy");
    expect(s.flow).toBe(flow);
    expect(s.clipboard).toBe(clipboard);
    expect(s.confirmedBox).toBe(confirmedBox);
    expect(s.isEditing).toBe(true);
    expect(s.drainReleased()).toEqual([]);
  });
  it("never releases a borrowed handle across clipboard and history changes", async () => {
    const operations = [
      "loadStructure",
      "completeCopy",
      "clearClipboard",
      "endPasting",
      "leaveBuildMode",
      "clearHistory",
    ] as const;
    await fc.assert(
      fc.property(fc.array(fc.constantFrom(...operations)), (actions) => {
        const s = builder();
        s.loadStructure(borrowed);
        actions.forEach((action, n) => {
          if (action === "loadStructure") s.loadStructure(borrowed);
          else if (action === "completeCopy") copyOwned(s, n);
          else s[action]();
          expect(s.drainReleased()).not.toContain(borrowed.contents.handle);
        });
      }),
    );
  });
  it("startAt marks the first corner", () => {
    const session = builder();
    startAt(session, { dimensionId: dim, cell: from, material: stone });
    expect(session.flow).toMatchObject({
      kind: "point1",
      start: { cell: from },
    });
  });

  it("selectBetween confirms the tapped span of a level rectangle", () => {
    const session = builder();
    selectBetween(session, corners);
    expect(session.flow).toMatchObject({
      kind: "selected",
      selection: { box: boxOf(from, to) },
    });
  });

  it("aimLiveHeight leaves the requested height live until the tapped span is confirmed", () => {
    const session = builder();
    aimLiveHeight(session, { ...corners, height: 4 });
    expect(session.flow).toMatchObject({ kind: "baseHeight", liveHeight: 4 });
    expect(session.confirmTappedSpan(OVERWORLD_RANGE)).toBe(true);
    expect(session.flow).toMatchObject({
      kind: "selected",
      selection: { box: boxOf(from, to) },
    });
    expect(session.confirmTappedSpan(OVERWORLD_RANGE)).toBe(false);
  });

  it("enterHeightStep aims an unlocked roof at the requested layer", () => {
    const session = builder();
    selectBetween(session, corners);
    enterHeightStep(session, "hip", { height: 2 });
    expect(session.flow).toMatchObject({
      kind: "heightStep",
      heightedKind: "hip",
      liveHeight: 2,
    });
  });

  it("enterTerrainConfirm requests confirmation of the chosen operation", () => {
    const session = builder();
    selectBetween(session, corners);
    enterTerrainConfirm(session, "fillBelow");
    expect(session.flow).toMatchObject({
      kind: "terrainConfirm",
      op: "fillBelow",
    });
  });

  it("enterStairContents confirms a goal beyond the selected row", () => {
    const session = builder();
    selectBetween(session, { ...corners, to: cellOf({ ...to, z: 0 }) });
    enterStairContents(session, "stairs", cellOf({ ...to, y: 12 }));
    expect(session.flow).toMatchObject({
      kind: "stairContents",
      staircase: { rise: 2, run: 4 },
    });
  });

  it("holdClipboard starts aiming the copied selection", () => {
    const session = builder();
    const selection = selectionOf(dim, boxOf(from, to), stone);
    const clipboard = structureClipboard(selection.box, () => stone);
    copyToClipboard(session, selection, clipboard);
    expect(session.flow.kind).toBe("pasteAim");
    expect(session.clipboard).toBe(clipboard);
    expect(session.confirmedBox).toBe(selection);
  });
});

describe("undo history", () => {
  it("never exceeds depth and keeps the newest records in order", async () => {
    await fc.assert(
      fc.property(
        fc.array(recordArb, { maxLength: 40 }),
        fc.integer({ min: 1, max: 12 }),
        (records, depth) => {
          const h = records.reduce<UndoHistory>(
            (acc, r) => withEntry(acc, cells(r), depth).history,
            EMPTY_HISTORY,
          );
          expect(h.entries.length).toBeLessThanOrEqual(depth);
          expect(h.entries).toEqual(records.slice(-depth).map(cells));
        },
      ),
    );
  });

  it("takeLast returns the record just added", async () => {
    await fc.assert(
      fc.property(fc.array(recordArb, { maxLength: 5 }), recordArb, (rs, r) => {
        const h = rs.reduce<UndoHistory>(
          (acc, x) => withEntry(acc, cells(x), 10).history,
          EMPTY_HISTORY,
        );
        const taken = takeLast(withEntry(h, cells(r), 10).history);
        expect(taken.entry).toEqual(cells(r));
        expect(taken.rest).toEqual(h);
      }),
    );
  });

  it("does not add an empty record", () => {
    const before = boxOf(
      cellOf({ x: 0, y: 0, z: 0 }),
      cellOf({ x: 1, y: 0, z: 1 }),
    );
    const empty: EditRecord = {
      dimensionId: dim,
      changes: [],
      selection: { before, beforeTaps: cornerTaps(before), after: before },
    };
    expect(withEntry(EMPTY_HISTORY, cells(empty), 10).history).toBe(
      EMPTY_HISTORY,
    );
  });

  const stepsArb = fc.array(fc.boolean(), { maxLength: 40 }).map((kinds) =>
    kinds.map((snapshot, index) => ({
      entry: snapshot ? snapshotAt(index) : cells(recordAt(index)),
    })),
  );

  it("caps mixed history, reports every evicted snapshot once and takes newest first", async () => {
    await fc.assert(
      fc.property(stepsArb, fc.integer({ min: 0, max: 12 }), (steps, depth) => {
        let history = EMPTY_HISTORY;
        const dropped: StructureHandle[] = [];
        const pushed: UndoEntry[] = [];
        for (const { entry } of steps) {
          pushed.push(entry);
          const result = withEntry(history, entry, depth);
          history = result.history;
          dropped.push(...result.dropped);
          expect(history.entries).toEqual(
            pushed.slice(pushed.length - Math.min(pushed.length, depth)),
          );
          const evicted = pushed.slice(0, Math.max(0, pushed.length - depth));
          expect(dropped).toEqual(
            evicted.flatMap((e) =>
              e.kind === "snapshot" ? [e.snapshot.handle] : [],
            ),
          );
          expect(new Set(dropped).size).toBe(dropped.length);
          for (const e of history.entries)
            if (e.kind === "snapshot")
              expect(dropped).not.toContain(e.snapshot.handle);
        }
        const expected = [...history.entries].reverse();
        for (const entry of expected) {
          const result = takeLast(history);
          expect(result.entry).toBe(entry);
          history = result.rest;
        }
        expect(takeLast(history).entry).toBeUndefined();
      }),
    );
  });

  it("clearHistory releases held snapshots and empties mixed history", async () => {
    await fc.assert(
      fc.property(stepsArb, (steps) => {
        const session = new BuildSession(asPlayerId("p1"));
        const expected = steps
          .slice(-BUILD_SPEC.undoDepth)
          .flatMap(({ entry }) =>
            entry.kind === "snapshot" ? [entry.snapshot.handle] : [],
          );
        for (const { entry } of steps) {
          if (entry.kind === "snapshot") {
            session.recordSnapshot(entry.snapshot);
          } else session.finishEdit(entry.record, "undoable");
        }
        session.drainReleased();
        session.clearHistory();
        expect(session.drainReleased()).toEqual(expected);
        expect(session.hasHistory).toBe(false);
        expect(session.takeUndo()).toBe("nothingToUndo");
        session.clearHistory();
        expect(session.drainReleased()).toEqual([]);
      }),
    );
  });

  it("session retains successive snapshots until the shared cap is exceeded", () => {
    const s = new BuildSession(asPlayerId("p1"));
    const first = snapshotAt(1);
    const second = snapshotAt(2);
    if (first.kind !== "snapshot" || second.kind !== "snapshot") return;
    s.recordSnapshot(first.snapshot);
    s.recordSnapshot(second.snapshot);
    expect(s.drainReleased()).toEqual([]);
    expect(s.takeUndo()).toEqual(second);
    expect(s.takeUndo()).toEqual(first);
    expect(s.takeUndo()).toBe("nothingToUndo");
  });
});

describe("build mode", () => {
  it("enters and leaves build mode after consecutive inputs and reports each transition once", async () => {
    const { modeEnterTicks, modeLeaveTicks } = BUILD_SPEC;
    const runLength = fc.integer({
      min: 1,
      max: 2 * Math.max(modeEnterTicks, modeLeaveTicks),
    });
    await fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.boolean(), runLength), {
          minLength: 1,
          maxLength: 20,
        }),
        (runs) => {
          const inputs = runs.flatMap(([holding, length]) =>
            Array<boolean>(length).fill(holding),
          );
          const session = new BuildSession(asPlayerId("p1"));
          let active = false;
          for (const [tick, holding] of inputs.entries()) {
            const before = active;
            const threshold = active ? modeLeaveTicks : modeEnterTicks;
            const recent = inputs.slice(
              Math.max(0, tick + 1 - threshold),
              tick + 1,
            );
            if (
              holding !== active &&
              recent.length === threshold &&
              recent.every((input) => input === holding)
            )
              active = holding;
            expect(session.tickMode({ holding })).toBe(before !== active);
            expect(session.isInBuildMode).toBe(active);
          }
        },
      ),
      {
        examples: [
          [
            [
              [true, modeEnterTicks],
              [false, modeLeaveTicks],
              [true, modeEnterTicks],
            ],
          ],
        ],
      },
    );
  });
});

it("activates build mode when a wand tap sets point 1", () => {
  const session = new BuildSession(asPlayerId("builder"));
  const start = cellOf({ x: 0, y: 64, z: 0 });
  expect(session.isInBuildMode).toBe(false);
  expect(session.tapBlock(dim, start, stone, OVERWORLD_RANGE).kind).toBe(
    "point1",
  );
  expect(session.isInBuildMode).toBe(true);
});

it("drops a start tapped before the enter delay when the player switches away", () => {
  const session = new BuildSession(asPlayerId("builder"));
  session.tickMode({ holding: true });
  session.tapBlock(dim, cellOf({ x: 0, y: 64, z: 0 }), stone, OVERWORLD_RANGE);
  for (let tick = 1; tick < 6; tick++) {
    expect(session.tickMode({ holding: false })).toBe(false);
    expect(session.isInBuildMode).toBe(true);
  }
  expect(session.tickMode({ holding: false })).toBe(true);
  expect(session.isInBuildMode).toBe(false);
  session.leaveBuildMode();
  expect(session.flow.kind).toBe("idle");
});

it("keeps build mode active when a wand tap fixes an endpoint", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 20 }),
      fc.boolean(),
      (length, line) => {
        const session = new BuildSession(asPlayerId("builder"));
        const from = cellOf({ x: 0, y: 60, z: 0 });
        const to = cellOf({ ...from, x: length, z: line ? 0 : length });
        session.tapBlock(dim, from, stone, OVERWORLD_RANGE);
        session.tapAir(to, OVERWORLD_RANGE);
        expect(session.isInBuildMode).toBe(true);
        expect(session.flow.kind).toBe(line ? "selected" : "baseHeight");
        expect(session.confirmLiveHeight()).toBe(!line);
        expect(session.flow.kind).toBe("selected");
      },
    ),
  );
});

describe("BuildSession", () => {
  const session = () => new BuildSession(asPlayerId("p1"));

  it("takes the undo hint only once per session", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), (calls) => {
        const s = session();
        expect(s.takeUndoHint()).toBe(true);
        for (let i = 0; i < calls; i++) expect(s.takeUndoHint()).toBe(false);
        expect(session().takeUndoHint()).toBe(true);
      }),
    );
  });

  it("refuses busy on a second beginEdit without finishEdit", () => {
    const s = session();
    expect(s.beginEdit()).toBeUndefined();
    expect(s.beginEdit()).toBe("busy");
    expect(undoRecord(s.takeUndo())).toBe("busy");
    s.finishEdit(recordAt(1), "undoable");
    expect(s.beginEdit()).toBeUndefined();
  });

  it.each(["undo", "irreversible"] as const)(
    "leaves the history unchanged when finishing an %s edit",
    (kind) => {
      const s = session();
      s.beginEdit();
      s.finishEdit(recordAt(1), "undoable");
      s.beginEdit();
      s.finishEdit(recordAt(2), kind);
      expect(s.isEditing).toBe(false);
      expect(undoRecord(s.takeUndo())).toEqual(recordAt(1));
      expect(undoRecord(s.takeUndo())).toBe("nothingToUndo");
    },
  );
});

// Clipboard capture visits every cell, and nearby taps exercise level selections.
const near = cellIn(10);
const boxArb = fc.tuple(near, near).map(([a, b]) => boxOf(a, b));
const dimensionArb = fc.string().map(asDimensionId);
const clipboardArb = boxArb.map((box) => structureClipboard(box, () => stone));
const flowKinds = [
  "idle",
  "point1",
  "selected",
  "baseHeight",
  "heightStep",
  "pasteAim",
  "stairAim",
  "stairContents",
  "terrainConfirm",
] as const;
const flowArb = fc.record({
  kind: fc.constantFrom(...flowKinds),
  from: near,
  to: near,
  dimensionId: dimensionArb,
  width: fc.integer({ min: 2, max: 10 }),
  depth: fc.integer({ min: 2, max: 10 }),
  height: fc.integer({ min: 1, max: 10 }),
  heightedKind: fc.constantFrom(
    "cube" as const,
    "cylinder" as const,
    "sphere" as const,
    "gable" as const,
    "hip" as const,
  ),
  buildMenu: fc.boolean(),
});

function setupFlow(
  session: BuildSession,
  input: ReturnType<typeof flowArb.generate>["value"],
) {
  const {
    kind,
    from,
    dimensionId,
    width,
    depth,
    height,
    heightedKind,
    buildMenu,
  } = input;
  const corners = {
    from,
    to: cellOf({ x: from.x + width - 1, y: from.y, z: from.z + depth - 1 }),
    dimensionId,
    material: stone,
  };
  switch (kind) {
    case "idle":
      break;
    case "point1":
      startAt(session, { dimensionId, cell: from, material: stone });
      break;
    case "selected":
      selectBetween(session, { ...corners, to: input.to });
      if (
        buildMenu &&
        shapeMenu(session.flow).some(({ id }) => id === "buildShape")
      )
        session.openBuildMenu();
      break;
    case "baseHeight":
      aimLiveHeight(session, { ...corners, height });
      break;
    case "heightStep":
      selectBetween(session, {
        ...corners,
        to: cellOf({ ...corners.to, y: from.y + height - 1 }),
      });
      enterHeightStep(session, heightedKind, { height });
      break;
    case "pasteAim":
      expect(session.resumePasteAim()).toBe(true);
      break;
    case "stairAim":
    case "stairContents":
      selectBetween(session, {
        ...corners,
        to: cellOf({ ...from, x: from.x + width - 1 }),
      });
      if (kind === "stairAim")
        expect(session.chooseStairs("stairs")).toBeUndefined();
      else
        enterStairContents(
          session,
          "stairs",
          cellOf({ ...from, y: from.y + 2, z: from.z + 4 }),
        );
      break;
    case "terrainConfirm":
      selectBetween(session, corners);
      enterTerrainConfirm(session, "fillBelow");
      break;
  }
  expect(session.flow.kind).toBe(kind);
  return session.flow;
}

it("resumes only idle and selected clipboards at the copied facing", async () => {
  await fc.assert(
    fc.property(flowArb, (input) => {
      const { from, dimensionId } = input;
      const selection = selectionOf(dimensionId, boxOf(from, from), stone);
      const clipboard = structureClipboard(selection.box);
      for (const kind of flowKinds) {
        for (const held of [false, true]) {
          if (!held && kind === "pasteAim") continue;
          const session = new BuildSession(asPlayerId("builder"));
          session.confirmBox(selection);
          if (held) holdClipboard(session, clipboard);
          const flow = setupFlow(session, { ...input, kind });
          if (flow.kind === "pasteAim") {
            session.tapPaste(blockTapOf(dimensionId, from), 20, "west");
            for (let i = 0; i < 3; i++) session.rotatePaste();
          }
          const before = session.flow;
          const confirmed = session.confirmedBox;
          const allowed =
            held && (flow.kind === "idle" || flow.kind === "selected");
          expect(session.resumePasteAim()).toBe(allowed);
          if (allowed)
            expect(session.flow).toEqual({
              kind: "pasteAim",
              manualTurn: NO_TURN,
            });
          else expect(session.flow).toBe(before);
          expect(session.confirmedBox).toBe(confirmed);
          expect(session.clipboard).toBe(held ? clipboard : undefined);
        }
      }
    }),
  );
});

it("activates paste aiming for a delayed Copy and leaves after six ticks without a build item", () => {
  const session = new BuildSession(asPlayerId("builder"));
  const point = cellOf({ x: 0, y: 64, z: 0 });
  const box = boxOf(point, point);
  session.completeCopy(selectionOf(dim, box, stone), structureClipboard(box));
  expect(session.flow.kind).toBe("pasteAim");
  expect(session.isInBuildMode).toBe(true);

  for (let tick = 1; tick <= BUILD_SPEC.modeLeaveTicks; tick++) {
    expect(session.tickMode({ holding: false })).toBe(
      tick === BUILD_SPEC.modeLeaveTicks,
    );
  }
  expect(session.isInBuildMode).toBe(false);
  session.leaveBuildMode();
  expect(session.flow.kind).toBe("idle");
  expect(session.clipboard).toBeUndefined();
});

it("completeCopy replaces the clipboard and box and enters paste aiming from any flow without changing history", async () => {
  await fc.assert(
    fc.property(
      flowArb,
      dimensionArb,
      boxArb,
      clipboardArb,
      fc.array(recordArb, { maxLength: BUILD_SPEC.undoDepth }),
      (flow, dimensionId, box, clipboard, records) => {
        const session = new BuildSession(asPlayerId("p1"));
        session.confirmBox(
          selectionOf(
            dim,
            boxOf(cellOf({ x: 0, y: 0, z: 0 }), cellOf({ x: 0, y: 0, z: 0 })),
            stone,
          ),
        );
        holdClipboard(
          session,
          structureClipboard(box, () => AIR),
        );
        setupFlow(session, flow);
        for (const record of records) session.finishEdit(record, "undoable");
        session.completeCopy(selectionOf(dimensionId, box, stone), clipboard);
        expect(session.flow).toEqual({ kind: "pasteAim", manualTurn: 0 });
        expect(session.clipboard).toBe(clipboard);
        expect(session.confirmedBox).toEqual({
          material: stone,
          dimensionId,
          box,
        });
        for (const record of [...records].reverse())
          expect(undoRecord(session.takeUndo())).toBe(record);
        expect(undoRecord(session.takeUndo())).toBe("nothingToUndo");
      },
    ),
  );
});

it("leaveBuildMode discards the clipboard in every flow and is idempotent", async () => {
  const idle = new BuildSession(asPlayerId("p1"));
  const cell = cellOf({ x: 0, y: 64, z: 0 });
  idle.confirmBox(selectionOf(dim, boxOf(cell, cell), stone));
  idle.leaveBuildMode();
  expect(idle.confirmedBox).toBeUndefined();

  await fc.assert(
    fc.property(
      flowArb,
      dimensionArb,
      fc.option(boxArb, { nil: undefined }),
      fc.option(clipboardArb, { nil: undefined }),
      (flow, dimensionId, box, clipboard) => {
        const session = new BuildSession(asPlayerId("p1"));
        if (box) session.confirmBox(selectionOf(dimensionId, box, stone));
        if (clipboard) holdClipboard(session, clipboard);
        fc.pre(flow.kind !== "pasteAim" || !!clipboard);
        setupFlow(session, flow);
        session.leaveBuildMode();
        expect(session.flow).toEqual({ kind: "idle" });
        expect(session.clipboard).toBeUndefined();
        expect(session.confirmedBox).toBeUndefined();
        const idle = session.flow;
        session.leaveBuildMode();
        expect(session.flow).toBe(idle);
        expect(session.clipboard).toBeUndefined();
        expect(session.confirmedBox).toBeUndefined();
      },
    ),
  );
});

it("uses the six-layer bounds for Copy after editing a filled floor's height", () => {
  const session = new BuildSession(asPlayerId("builder"));
  const floor = boxOf(
    cellOf({ x: 0, y: 64, z: 0 }),
    cellOf({ x: 3, y: 64, z: 3 }),
  );
  session.confirmBox(
    selectionOf(dim, floor, stone),
    "selected",
    cornerTaps(floor),
  );
  expect(session.adjustHeight(OVERWORLD_RANGE)).toBe(true);
  session.aimHeight(
    { origin: { x: 2, y: 64.5, z: -10 }, direction: { x: 0, y: 0.38, z: 1 } },
    OVERWORLD_RANGE,
  );
  session.confirmLiveHeight();
  expect(session.confirmedBox?.box).toEqual(boxWithHeight(floor, 6));
});

it("endPasting clears every flow, clipboard and confirmed box without changing history", async () => {
  await fc.assert(
    fc.property(
      flowArb,
      dimensionArb,
      fc.option(boxArb, { nil: undefined }),
      fc.option(clipboardArb, { nil: undefined }),
      recordArb,
      (flow, dimensionId, box, clipboard, record) => {
        const session = new BuildSession(asPlayerId("p1"));
        if (box) session.confirmBox(selectionOf(dimensionId, box, stone));
        if (clipboard) holdClipboard(session, clipboard);
        fc.pre(flow.kind !== "pasteAim" || !!clipboard);
        setupFlow(session, flow);
        session.finishEdit(record, "undoable");
        session.endPasting();
        expect(session.flow).toEqual({ kind: "idle" });
        expect(session.clipboard).toBeUndefined();
        expect(session.confirmedBox).toBeUndefined();
        expect(undoRecord(session.takeUndo())).toBe(record);
      },
    ),
  );
});

it("startNewCopy idles any paste aiming, clears the box, and keeps the clipboard and history", async () => {
  await fc.assert(
    fc.property(clipboardArb, boxArb, recordArb, (clipboard, box, record) => {
      const session = new BuildSession(asPlayerId("p1"));
      session.completeCopy(selectionOf(dim, box, stone), clipboard);
      session.finishEdit(record, "undoable");
      session.tapPaste(blockTapOf(dim, box.min), 20, "north");
      session.rotatePaste();
      session.startNewCopy();
      expect(session.flow).toEqual({ kind: "idle" });
      expect(session.confirmedBox).toBeUndefined();
      expect(session.clipboard).toBe(clipboard);
      expect(undoRecord(session.takeUndo())).toBe(record);
      session.leaveBuildMode();
      expect(session.flow).toEqual({ kind: "idle" });
      expect(session.clipboard).toBeUndefined();
    }),
  );
});

it("releases only replaced or cleared structure handles and retains identical handles", async () => {
  await fc.assert(
    fc.property(
      fc.uuid(),
      fc.uuid(),
      fc.constantFrom("clearClipboard", "endPasting", "leaveBuildMode"),
      (first, second, exit) => {
        const session = new BuildSession(asPlayerId("builder"));
        const box = boxOf(
          cellOf({ x: 0, y: 0, z: 0 }),
          cellOf({ x: 0, y: 0, z: 0 }),
        );
        const selection = selectionOf(dim, box, stone);
        const clipboard = (raw: string) =>
          clipboardOf({
            selection,
            facing: "east",
            handle: structureHandle(raw),
          });
        const a = clipboard(first);
        const b = clipboard(second);
        session.completeCopy(selection, a);
        session.clearClipboard();
        session.completeCopy(selection, clipboard(first));
        expect(session.drainReleased()).toEqual([]);
        session.completeCopy(selection, b);
        expect(session.drainReleased()).toEqual(
          first === second ? [] : [a.contents.handle],
        );
        session[exit]();
        expect(session.drainReleased()).toEqual([b.contents.handle]);
        session[exit]();
        expect(session.drainReleased()).toEqual([]);
        const next = structureClipboard(box, () => stone);
        session.completeCopy(selection, next);
        session[exit]();
        session[exit]();
        expect(session.drainReleased()).toEqual([next.contents.handle]);
      },
    ),
  );
});

it("confirms a box as an active root selection with matching Copy bounds", async () => {
  await fc.assert(
    fc.property(
      fc.tuple(cell, cell).map(([a, b]) => boxOf(a, b)),
      dimensionArb,
      (box, dimensionId) => {
        const session = new BuildSession(asPlayerId("p1"));
        const selection = selectionOf(dimensionId, box, stone);
        session.confirmBox(selection, "selected", cornerTaps(selection.box));
        expect(session.flow).toEqual({
          kind: "selected",
          menuLevel: "root",
          rootShown: true,
          ...tappedSelection(selection, box.min, box.max),
        });
        expect(session.confirmedBox).toBe(selection);
        expect(session.isInBuildMode).toBe(true);
      },
    ),
  );
});

it("uses the supplied taps even when replacing a selected box, and defaults to idle", async () => {
  await fc.assert(
    fc.property(near, near, (from, to) => {
      const box = boxOf(from, to);
      const session = new BuildSession(asPlayerId("p1"));
      const selection = selectionOf(dim, box, stone);
      selectBetween(session, {
        dimensionId: dim,
        from: box.min,
        to: box.max,
        material: stone,
      });
      if (shapeMenu(session.flow).some(({ id }) => id === "buildShape"))
        session.openBuildMenu();
      session.confirmBox(selection, "selected", { from, to });
      expect(session.flow).toEqual({
        kind: "selected",
        menuLevel: "root",
        rootShown: true,
        ...tappedSelection(selection, from, to),
      });
      session.confirmBox(selection);
      expect(session.flow).toEqual({ kind: "idle" });
      expect(session.confirmedBox).toBe(selection);
    }),
  );
});

it("confirming a box from a selection or terrain confirmation keeps the tapped points", async () => {
  await fc.assert(
    fc.property(
      near,
      near,
      fc.integer({ min: 1, max: 10 }),
      fc.constantFrom("selected" as const, "terrainConfirm" as const),
      (from, to, height, kind) => {
        const session = new BuildSession(asPlayerId("p1"));
        const selection = selectionOf(dim, boxOf(from, to), stone);
        selectBetween(session, { dimensionId: dim, from, to, material: stone });
        if (kind === "selected") {
          if (shapeMenu(session.flow).some(({ id }) => id === "buildShape"))
            session.openBuildMenu();
        } else enterTerrainConfirm(session, "fillBelow");
        const flow = session.flow;
        if (flow.kind !== "selected" && flow.kind !== "terrainConfirm")
          throw new Error("Expected selection or terrain confirmation");
        const next = selectionOf(
          dim,
          boxWithHeight(selection.box, height),
          stone,
        );
        session.confirmBox(next, "selected", flow.taps);
        expect(session.flow).toEqual({
          kind: "selected",
          menuLevel: "root",
          rootShown: true,
          ...tappedSelection(next, from, to),
        });
      },
    ),
  );
});

it("replaces taps and bounds together only while selected or aiming height", async () => {
  await fc.assert(
    fc.property(flowArb, boxArb, (input, box) => {
      const session = new BuildSession(asPlayerId("p1"));
      if (input.kind === "pasteAim")
        holdClipboard(session, structureClipboard(box));
      const flow = setupFlow(session, input);
      const selection = selectionOf(dim, box, stone);
      const taps = { from: box.max, to: box.min };
      session.replaceSelection(selection, taps, OVERWORLD_RANGE);
      if (flow.kind === "selected" || flow.kind === "baseHeight") {
        expect(session.flow).toMatchObject({
          kind: flow.kind,
          ...tappedSelection(selection, taps.from, taps.to),
        });
        if (flow.kind === "baseHeight")
          expect(session.flow).toMatchObject({
            baseBox: boxWithHeight(box, 1),
            liveHeight: Math.min(
              flow.liveHeight,
              selectionHeightLimit(box, OVERWORLD_RANGE),
            ),
          });
      } else expect(session.flow).toBe(flow);
      expect(session.confirmedBox).toBeUndefined();
    }),
  );
});

it("advances rotation selections and only updates confirmed boxes in the same dimension", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: -50, max: 50 }),
      fc.boolean(),
      (x, sameDimension) => {
        const session = new BuildSession(asPlayerId("alex"));
        const box = boxOf(
          cellOf({ x, y: 0, z: 0 }),
          cellOf({ x: x + 4, y: 2, z: 1 }),
        );
        const confirmedDimension = sameDimension
          ? dim
          : asDimensionId("nether");
        session.confirmBox(
          selectionOf(confirmedDimension, box, stone),
          "selected",
          cornerTaps(box),
        );
        const target = planRotationAboutCenter(box).target;
        session.replaceSelection(
          selectionOf(dim, target, stone),
          cornerTaps(target),
          OVERWORLD_RANGE,
        );
        expect(session.flow).toEqual({
          kind: "selected",
          menuLevel: "root",
          rootShown: true,
          ...tappedSelection(
            selectionOf(dim, target, stone),
            target.min,
            target.max,
          ),
        });
        expect(session.confirmedBox).toEqual(
          selectionOf(confirmedDimension, sameDimension ? target : box, stone),
        );
      },
    ),
  );
});

it.each(["endPasting", "leaveBuildMode", "clearSelection"] as const)(
  "%s clears the selection while retaining history",
  async (exit) => {
    await fc.assert(
      fc.property(recordArb, (record) => {
        const session = new BuildSession(asPlayerId("alex"));
        const box = boxOf(
          cellOf({ x: 0, y: 0, z: 0 }),
          cellOf({ x: 4, y: 2, z: 1 }),
        );
        session.confirmBox(
          selectionOf(dim, box, stone),
          "selected",
          cornerTaps(box),
        );
        session.finishEdit(record, "undoable");
        session[exit]();
        expect(session.flow).toEqual({ kind: "idle" });
        expect(session.confirmedBox).toBeUndefined();
        expect(session.takeUndo()).toEqual(cells(record));
      }),
    );
  },
);

it("keeps locked box heights unchanged when aiming", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 2, max: 40 }),
      fc.integer(),
      (height, requested) => {
        const session = new BuildSession(asPlayerId("builder"));
        selectBetween(session, {
          dimensionId: dim,
          from: cellOf({ x: 0, y: 60, z: 0 }),
          to: cellOf({ x: 4, y: 60 + height - 1, z: 5 }),
          material: stone,
        });
        const flow = enterHeightStep(session, "cylinder");
        expect(
          session.aimHeight(
            {
              origin: { x: -10, y: requested, z: 2 },
              direction: { x: 1, y: 0, z: 0 },
            },
            OVERWORLD_RANGE,
          ),
        ).toBe(false);
        expect(session.flow).toBe(flow);
      },
    ),
  );
});
