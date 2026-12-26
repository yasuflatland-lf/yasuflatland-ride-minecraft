import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { RotatePasteAim } from "../../../src/application/build/rotatePasteAim";
import { AIR, blockStateOf } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { cellBox } from "../../../src/domain/build/box";
import { borrowedClipboard } from "../../../src/domain/build/clipboard/clipboard";
import { FACINGS } from "../../../src/domain/build/rotation/facing";
import { nextQuarterTurn } from "../../../src/domain/build/rotation/quarterTurn";
import { selectionOf } from "../../../src/domain/build/selection";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { cell } from "../../support/arbitraries";
import { structureClipboard } from "../../support/buildClipboard";
import {
  enterHeightStep,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { playerId } from "../../support/buildValues";
import { FakeFeedback, FakeSessions, fakePlacerMemory, nether } from "./fakes";

it("hints and preserves every inactive flow, including a missing session", async () => {
  await fc.assert(
    fc.property(cell, fc.boolean(), (at, hasClipboard) => {
      const repo = new FakeSessions();
      const feedback = new FakeFeedback();
      const rotate = new RotatePasteAim(repo, fakePlacerMemory(), feedback);
      expect(rotate.execute({ playerId })).toBe("ignored");
      expect(repo.get(playerId)).toBeUndefined();
      const session = repo.getOrCreate(playerId);
      const create = vi.spyOn(repo, "getOrCreate");
      const box = cellBox(cellOf(at), cellOf(at));
      if (hasClipboard)
        session.completeCopy(
          selectionOf(nether, box, AIR),
          structureClipboard(box),
        );
      const clipboard = session.clipboard;
      const corners = {
        dimensionId: nether,
        from: cellOf(at),
        to: cellOf({ ...at, x: at.x + 2, z: at.z + 2 }),
        material: blockStateOf("minecraft:stone"),
      };
      const flows = ["idle", "point1", "selected", "heightStep"] as const;
      for (const kind of flows) {
        session.clearSelection();
        if (kind === "point1")
          startAt(session, {
            dimensionId: nether,
            cell: corners.from,
            material: corners.material,
          });
        if (kind === "selected" || kind === "heightStep")
          selectBetween(session, corners);
        if (kind === "heightStep") enterHeightStep(session, "hip");
        const flow = session.flow;
        expect(rotate.execute({ playerId })).toBe("ignored");
        expect(session.flow).toBe(flow);
        expect(session.clipboard).toBe(clipboard);
        expect(session.hasHistory).toBe(false);
        expect(session.isEditing).toBe(false);
      }
      expect(create).not.toHaveBeenCalled();
      expect(feedback.messages).toEqual(
        Array.from({ length: flows.length + 1 }, () => ({
          message: "pasteInactive",
        })),
      );
    }),
  );
});

it("advances the effective turn for any copy and gaze facing without editing", async () => {
  await fc.assert(
    fc.property(
      cell,
      fc.constantFrom(...FACINGS),
      fc.constantFrom(...FACINGS),
      fc.integer({ min: 0, max: 3 }),
      (at, copied, gaze, turns) => {
        const repo = new FakeSessions();
        const feedback = new FakeFeedback();
        const session = repo.getOrCreate(playerId);
        const box = cellBox(cellOf(at), cellOf(at));
        const clipboard = { ...structureClipboard(box), facing: copied };
        session.completeCopy(selectionOf(nether, box, AIR), clipboard);
        session.tapPaste(blockTapOf(nether, box.min, "up"), 0, gaze);
        for (let i = 0; i < turns; i++) session.rotatePaste();
        const before = session.pasteTurn;
        const memory = fakePlacerMemory();
        expect(
          new RotatePasteAim(repo, memory, feedback).execute({ playerId }),
        ).toBe("rotated");
        expect(memory.remember).not.toHaveBeenCalled();
        expect(memory.placementOf).not.toHaveBeenCalled();
        expect(session.pasteTurn).toBe(nextQuarterTurn(before));
        expect(session.clipboard).toBe(clipboard);
        expect(session.confirmedBox).toEqual({
          material: AIR,
          dimensionId: nether,
          box,
        });
        expect(session.hasHistory).toBe(false);
        expect(session.isEditing).toBe(false);
        expect(feedback.messages).toEqual([]);
      },
    ),
  );
});

it("remembers a borrowed turn before the first tap with its lift", () => {
  const repo = new FakeSessions(),
    memory = fakePlacerMemory();
  const name = structureHandle("mystructure:house");
  repo.getOrCreate(playerId).loadStructure(
    borrowedClipboard({
      name,
      size: { x: 2, y: 1, z: 1 },
      front: "south",
      lift: 4,
    }),
    undefined,
  );
  new RotatePasteAim(repo, memory, new FakeFeedback()).execute({ playerId });
  expect(memory.remember).toHaveBeenCalledWith(name, {
    front: "east",
    lift: 4,
  });
});

it("refuses changes during reading without touching the session or memory", () => {
  const repo = new FakeSessions(),
    memory = fakePlacerMemory(),
    feedback = new FakeFeedback();
  const session = repo.getOrCreate(playerId);
  const clipboard = borrowedClipboard({
    name: structureHandle("pack:room"),
    size: { x: 3, y: 1, z: 3 },
    front: undefined,
    lift: 4,
  });
  session.loadStructure(clipboard, undefined);
  const flow = session.flow;
  expect(new RotatePasteAim(repo, memory, feedback).execute({ playerId })).toBe(
    "ignored",
  );
  expect(session.clipboard).toBe(clipboard);
  expect(session.flow).toBe(flow);
  expect(memory.placementOf).not.toHaveBeenCalled();
  expect(memory.remember).not.toHaveBeenCalled();
  expect(feedback.messages).toEqual([{ message: "structureReading" }]);
});
