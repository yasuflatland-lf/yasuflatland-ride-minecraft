import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { RotatePasteAim } from "../../../src/application/build/rotatePasteAim";
import { AIR, blockStateOf } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { boxOf } from "../../../src/domain/build/box";
import { FACINGS } from "../../../src/domain/build/rotation/facing";
import { nextQuarterTurn } from "../../../src/domain/build/rotation/quarterTurn";
import { selectionOf } from "../../../src/domain/build/selection";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { structureClipboard } from "../../support/buildClipboard";
import {
  enterHeightStep,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { FakeFeedback, FakeSessions, nether } from "./fakes";

const playerId = asPlayerId("p");
const coordinate = fc.integer({ min: -100, max: 100 });
const cell = fc.record({ x: coordinate, y: coordinate, z: coordinate });

it("hints and preserves every inactive flow, including a missing session", async () => {
  await fc.assert(
    fc.property(cell, fc.boolean(), (at, hasClipboard) => {
      const repo = new FakeSessions();
      const feedback = new FakeFeedback();
      const rotate = new RotatePasteAim(repo, feedback);
      expect(rotate.execute({ playerId })).toBe("ignored");
      expect(repo.get(playerId)).toBeUndefined();
      const session = repo.getOrCreate(playerId);
      const create = vi.spyOn(repo, "getOrCreate");
      const box = boxOf(cellOf(at), cellOf(at));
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
        const box = boxOf(cellOf(at), cellOf(at));
        const clipboard = { ...structureClipboard(box), facing: copied };
        session.completeCopy(selectionOf(nether, box, AIR), clipboard);
        session.tapPaste(blockTapOf(nether, box.min, "up"), 0, gaze);
        for (let i = 0; i < turns; i++) session.rotatePaste();
        const before = session.pasteTurn;
        expect(new RotatePasteAim(repo, feedback).execute({ playerId })).toBe(
          "rotated",
        );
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
