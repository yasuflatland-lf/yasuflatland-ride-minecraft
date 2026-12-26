import * as fc from "fast-check";
import { expect, it } from "vitest";
import { MenuChoices } from "../../../src/application/build/menuChoices";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { cellBox } from "../../../src/domain/build/box";
import { cellOf } from "../../../src/domain/shared/cells";
import { DescribeBuild } from "../../../src/infrastructure/build/testHooks/describeBuild";
import {
  holdClipboard,
  structureClipboard,
} from "../../support/buildClipboard";
import {
  enterHeightStep,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { playerId, stone } from "../../support/buildValues";
import { FakeFeedback, FakeSessions, FakeWorld, overworld } from "./fakes";
import {
  from,
  menuCasesFor,
  menuUi,
  setupMenuChoices,
} from "./fakes/menuChoices";

function describeFor(repo: FakeSessions) {
  const choices = new MenuChoices(repo, menuCasesFor(repo), {
    blocks: new FakeWorld(),
    feedback: new FakeFeedback(),
    ...menuUi(),
  });
  return new DescribeBuild(repo, choices);
}

it("reports every flow, clipboard presence and domain paste entries without changing the session", async () => {
  await fc.assert(
    fc.property(
      fc
        .record({
          x: fc.integer({ min: -100, max: 100 }),
          y: fc.integer({ min: 0, max: 100 }),
          z: fc.integer({ min: -100, max: 100 }),
        })
        .map(cellOf),
      fc.boolean(),
      fc.boolean(),
      (cell, clipboard, history) => {
        const repo = new FakeSessions();
        const session = repo.getOrCreate(playerId);
        const describe = describeFor(repo);
        if (clipboard)
          holdClipboard(
            session,
            structureClipboard(cellBox(cell, cell), () => stone),
          );
        if (history)
          session.finishEdit(
            {
              dimensionId: overworld,
              changes: [{ cell, before: stone, after: stone }],
            },
            "undoable",
          );
        const corners = {
          dimensionId: overworld,
          from: cell,
          to: cellOf({ ...cell, x: cell.x + 2, z: cell.z + 2 }),
          material: stone,
        };
        for (const kind of [
          "idle",
          "point1",
          "selected",
          "build",
          "heightStep",
          "pasteAim",
        ] as const) {
          if (kind === "pasteAim" && !clipboard) continue;
          session.clearSelection();
          if (kind === "point1")
            startAt(session, { dimensionId: overworld, cell, material: stone });
          if (kind === "selected" || kind === "build" || kind === "heightStep")
            selectBetween(session, corners);
          if (kind === "build") expect(session.openBuildMenu()).toBe(true);
          if (kind === "heightStep") enterHeightStep(session, "hip");
          if (kind === "pasteAim") expect(session.resumePasteAim()).toBe(true);
          const flow = session.flow;
          expect(flow.kind).toBe(kind === "build" ? "selected" : kind);
          expect(describe.execute(playerId)).toEqual({
            flow: flow.kind,
            menuLevel:
              kind === "build"
                ? "build"
                : kind === "selected"
                  ? "root"
                  : undefined,
            clipboardHeld: clipboard,
            pasteTurn: 0,
            pasteMenu: ["newCopy", "endPaste", "cancel"],
          });
          expect(session.flow).toBe(flow);
          expect(session.hasHistory).toBe(history);
          expect(session.clipboard !== undefined).toBe(clipboard);
          expect(describe.editStatus(playerId)).toEqual({
            flow,
            borrowed: false,
            isEditing: false,
          });
        }
        session.beginEdit();
        expect(describe.editStatus(playerId).isEditing).toBe(true);
      },
    ),
  );
});

it("reports Paste here only while the copied target is shown", () => {
  const { repo, session, choices } = setupMenuChoices();
  const describe = new DescribeBuild(repo, choices);
  holdClipboard(session, structureClipboard(cellBox(from, from)));
  session.resumePasteAim();
  session.tapPaste(blockTapOf(overworld, from), 0, "east");
  expect(describe.execute(playerId).pasteMenu).toEqual([
    "pasteHere",
    "newCopy",
    "endPaste",
    "cancel",
  ]);
  session.pasted();
  expect(describe.execute(playerId).pasteMenu).toEqual([
    "newCopy",
    "endPaste",
    "cancel",
  ]);
});

it("describes a missing session as idle without creating it", () => {
  const repo = new FakeSessions();
  const describe = describeFor(repo);
  expect(describe.execute(playerId)).toEqual({
    flow: "idle",
    menuLevel: undefined,
    clipboardHeld: false,
    pasteTurn: 0,
    pasteMenu: ["newCopy", "endPaste", "cancel"],
  });
  expect(describe.editStatus(playerId)).toEqual({
    flow: { kind: "idle" },
    borrowed: false,
    isEditing: false,
  });
  expect(repo.get(playerId)).toBeUndefined();
});
