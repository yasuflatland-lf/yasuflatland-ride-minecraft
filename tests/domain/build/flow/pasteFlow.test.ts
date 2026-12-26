import * as fc from "fast-check";
import { expect, it } from "vitest";
import { blockTapOf } from "../../../../src/domain/build/blockTap";
import { cellBox } from "../../../../src/domain/build/box";
import { pasteMenu, utilityMenu } from "../../../../src/domain/build/flow/menu";
import {
  afterPaste,
  beginPasteAim,
  type PasteAim,
  rotatePasteAim,
  tapPasteAim,
} from "../../../../src/domain/build/flow/paste";
import {
  effectiveTurn,
  FACINGS,
  turnBetween,
} from "../../../../src/domain/build/rotation/facing";
import { selectionOf } from "../../../../src/domain/build/selection";
import { BuildSession } from "../../../../src/domain/build/session";
import { BUILD_SPEC } from "../../../../src/domain/build/spec";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../../src/domain/shared/ids";
import { cell } from "../../../support/arbitraries";
import {
  holdClipboard,
  structureClipboard,
} from "../../../support/buildClipboard";
import {
  enterHeightStep,
  selectBetween,
  startAt,
} from "../../../support/buildSession";
import { stone } from "../../../support/buildValues";

const dimensionId = asDimensionId("minecraft:overworld");

it("offers ordered paste entries independent of history and never paste or endPaste in the utility menu", async () => {
  await fc.assert(
    fc.property(
      cell,
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      (at, confirmed, clipboard, history) => {
        const session = new BuildSession(asPlayerId("p"));
        const box = cellBox(cellOf(at), cellOf(at));
        if (clipboard)
          holdClipboard(
            session,
            structureClipboard(box, () => stone),
          );
        if (history)
          session.finishEdit(
            {
              dimensionId,
              changes: [{ cell: cellOf(at), before: stone, after: stone }],
            },
            "undoable",
          );
        const corners = {
          dimensionId,
          material: stone,
          from: cellOf(at),
          to: cellOf({ ...at, x: at.x + 2, z: at.z + 2 }),
        };
        const setups = [
          () => {},
          () =>
            startAt(session, {
              dimensionId,
              cell: corners.from,
              material: stone,
            }),
          () => selectBetween(session, corners),
          () => {
            selectBetween(session, corners);
            session.openBuildMenu();
          },
          () => {
            selectBetween(session, corners);
            enterHeightStep(session, "gable");
          },
          ...(clipboard
            ? [
                () => {
                  expect(session.resumePasteAim()).toBe(true);
                },
              ]
            : []),
        ];
        for (const setup of setups) {
          session.clearSelection();
          if (confirmed)
            session.confirmBox(selectionOf(dimensionId, box, stone));
          setup();
          const entries = utilityMenu(session).map(({ id }) => id);
          expect(entries).not.toContain("endPaste");
          expect(entries).not.toContain("paste");
          expect(entries.includes("undo")).toBe(history);
          expect(pasteMenu(false).map(({ id }) => id)).toEqual([
            "newCopy",
            "endPaste",
            "cancel",
          ]);
          expect(pasteMenu(true).map(({ id }) => id)).toEqual([
            "pasteHere",
            "newCopy",
            "endPaste",
            "cancel",
          ]);
        }
      },
    ),
  );
});

it("derives the session turn from copy and first tap facings", async () => {
  await fc.assert(
    fc.property(
      cell,
      fc.constantFrom(...FACINGS),
      fc.constantFrom(...FACINGS),
      (at, copiedFacing, currentFacing) => {
        const session = new BuildSession(asPlayerId("p"));
        const idle = session.flow;
        session.tapPaste(blockTapOf(dimensionId, cellOf(at)), 0, currentFacing);
        expect(session.flow).toBe(idle);
        expect(session.pasteTurn).toBe(0);
        const box = cellBox(cellOf(at), cellOf(at));
        session.completeCopy(selectionOf(dimensionId, box, stone), {
          ...structureClipboard(box),
          facing: copiedFacing,
        });
        expect(session.pasteTurn).toBe(0);
        session.tapPaste(blockTapOf(dimensionId, cellOf(at)), 0, currentFacing);
        expect(session.pasteTurn).toBe(
          turnBetween(copiedFacing, currentFacing),
        );
      },
    ),
  );
});

const quarterTurn = fc.constantFrom(0, 1, 2, 3);

it("retaps preserve the first facing and manual turn until paste clears the target", async () => {
  await fc.assert(
    fc.property(
      cell,
      cell,
      quarterTurn,
      fc.constantFrom(...FACINGS),
      fc.constantFrom(...FACINGS),
      (a, b, manualTurn, first, second) => {
        const initial = { ...beginPasteAim(), manualTurn };
        const tap = blockTapOf(dimensionId, cellOf(a), "east");
        const aimed = tapPasteAim(initial, tap, first);
        expect(aimed.spot).toStrictEqual({ ...tap, facing: first });
        expect(Object.isFrozen(aimed.spot)).toBe(true);
        const moved = blockTapOf(dimensionId, cellOf({ ...b, x: a.x + 1 }));
        const next = tapPasteAim(aimed, moved, second);
        expect(next).toStrictEqual({
          ...initial,
          spot: { ...moved, facing: first },
        });
        expect(next.spot).not.toHaveProperty("face");
        expect(Object.isFrozen(next)).toBe(true);
        expect(afterPaste(next)).toStrictEqual(initial);
      },
    ),
  );
});

it("keeps the original face when a deliberate retap confirms the same block", () => {
  const session = new BuildSession(asPlayerId("p"));
  const at = cellOf({ x: 1, y: 2, z: 3 });
  const box = cellBox(at, at);
  session.completeCopy(
    selectionOf(dimensionId, box, stone),
    structureClipboard(box, () => stone),
  );
  const original = blockTapOf(dimensionId, at, "north");
  const retap = blockTapOf(dimensionId, at, "up");
  const quiet = BUILD_SPEC.tapConfirmQuietTicks;
  expect(session.tapPaste(original, 0, "north")).toBe("set");
  expect(session.tapPaste(retap, quiet, "east")).toBe("ignored");
  expect(session.tapPaste(retap, quiet + 1, "east")).toBe("confirm");
  expect(session.flow).toMatchObject({
    spot: { ...original, facing: "north" },
  });
});

it("rotates immutably through four turns while keeping facing", async () => {
  await fc.assert(
    fc.property(
      quarterTurn,
      fc.constantFrom(...FACINGS),
      (manualTurn, facing) => {
        const initial = tapPasteAim(
          { ...beginPasteAim(), manualTurn },
          blockTapOf(dimensionId, cellOf({ x: 0, y: 0, z: 0 })),
          facing,
        );
        let aim: PasteAim = initial;
        for (let i = 1; i <= 4; i++) {
          const previous = aim;
          aim = rotatePasteAim(aim);
          expect(aim).not.toBe(previous);
          expect(Object.isFrozen(aim)).toBe(true);
          expect(aim.manualTurn).toBe((manualTurn + i) % 4);
          expect(aim.spot?.facing).toBe(facing);
        }
        expect(aim).toEqual(initial);
        expect(initial.manualTurn).toBe(manualTurn);
      },
    ),
  );
});

it("resets manual rotation on a fresh copy and discards it on paste exits", async () => {
  await fc.assert(
    fc.property(
      cell,
      fc.integer({ min: 1, max: 3 }),
      fc.constantFrom(...FACINGS),
      fc.constantFrom(...FACINGS),
      (at, turns, copied, gaze) => {
        const session = new BuildSession(asPlayerId("p"));
        const box = cellBox(cellOf(at), cellOf(at));
        const clipboard = { ...structureClipboard(box), facing: copied };
        for (const exit of [
          () => session.startNewCopy(),
          () => session.endPasting(),
          () => session.leaveBuildMode(),
        ]) {
          session.completeCopy(selectionOf(dimensionId, box, stone), clipboard);
          session.tapPaste(blockTapOf(dimensionId, cellOf(at)), 0, gaze);
          for (let i = 0; i < turns; i++)
            expect(session.rotatePaste()).toBe(true);
          expect(session.pasteTurn).toBe(
            effectiveTurn(copied, gaze, turns as 1 | 2 | 3),
          );
          session.completeCopy(selectionOf(dimensionId, box, stone), clipboard);
          expect(session.flow).toEqual(beginPasteAim());
          session.rotatePaste();
          exit();
          expect(session.flow).toEqual({ kind: "idle" });
          expect(session.pasteTurn).toBe(0);
          session.completeCopy(selectionOf(dimensionId, box, stone), clipboard);
          expect(session.flow).toEqual(beginPasteAim());
        }
        const corners = {
          dimensionId,
          material: stone,
          from: cellOf(at),
          to: cellOf({ ...at, x: at.x + 2, z: at.z + 2 }),
        };
        for (const setup of [
          () => {},
          () =>
            startAt(session, {
              dimensionId,
              cell: corners.from,
              material: stone,
            }),
          () => selectBetween(session, corners),
          () => {
            selectBetween(session, corners);
            enterHeightStep(session, "hip");
          },
        ]) {
          session.clearSelection();
          setup();
          const flow = session.flow;
          expect(session.rotatePaste()).toBe(false);
          expect(session.flow).toBe(flow);
        }
      },
    ),
  );
});
