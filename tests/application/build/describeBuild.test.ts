import * as fc from "fast-check";
import { expect, it } from "vitest";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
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
import { FakeSessions, overworld } from "./fakes";

const playerId = asPlayerId("builder");
const stone = blockStateOf("minecraft:stone");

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
        const describe = new DescribeBuild(repo);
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

it("describes a missing session as idle without creating it", () => {
  const repo = new FakeSessions();
  const describe = new DescribeBuild(repo);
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
