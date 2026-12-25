import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { ChooseBoxStep } from "../../../src/application/build/chooseBoxStep";
import { CopyBox } from "../../../src/application/build/copyBox";
import { CopySelection } from "../../../src/application/build/copySelection";
import { CutBox } from "../../../src/application/build/cutBox";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import type { CellBox } from "../../../src/domain/build/box";
import { boxOf, volume } from "../../../src/domain/build/box";
import { selectionOf } from "../../../src/domain/build/selection";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { cell, WORLD_Y } from "../../support/arbitraries";
import {
  holdClipboard,
  structureClipboard,
} from "../../support/buildClipboard";
import {
  enterHeightStep,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import {
  FakeFeedback,
  FakeSessions,
  FakeWorld,
  nether,
  overworld,
} from "./fakes";
import { FakeStructureStore } from "./fakes/structureStore";

const playerId = asPlayerId("alex");
const stone = blockStateOf("minecraft:stone");
// Leave room for the largest offset before the world height cap clamps the selection.
const base = cell.map((c) =>
  cellOf({ ...c, y: Math.min(c.y, WORLD_Y.max - 5) }),
);
const offset = fc.record({
  x: fc.integer({ min: 0, max: 5 }),
  y: fc.integer({ min: 0, max: 5 }),
  z: fc.integer({ min: 0, max: 5 }),
});
function setup() {
  const repo = new FakeSessions();
  const world = new FakeWorld();
  const feedback = new FakeFeedback();
  const session = repo.getOrCreate(playerId);
  const actions = {
    copy: new CopyBox(repo, new FakeStructureStore(), feedback),
    cut: new CutBox(repo, world, new FakeStructureStore(), feedback, {
      warn: () => {},
    }),
  };
  return {
    repo,
    world,
    feedback,
    session,
    choose: new ChooseBoxStep(repo, actions, feedback, {
      facingOf: () => "east",
    }),
  };
}

it("copies every selected shape directly and confirms their bounding box", async () => {
  await fc.assert(
    fc.property(base, offset, fc.boolean(), (from, delta, reverse) => {
      const e = setup();
      const to = cellOf({
        x: from.x + delta.x,
        y: from.y + delta.y,
        z: from.z + delta.z,
      });
      selectBetween(e.session, {
        dimensionId: overworld,
        from: cellOf(reverse ? to : from),
        to: cellOf(reverse ? from : to),
        material: stone,
      });
      const begin = vi.spyOn(e.session, "beginEdit");
      e.choose.execute({ playerId, kind: "copy" });
      const box = boxOf(cellOf(from), to);
      expect(e.session.flow).toEqual({ kind: "pasteAim", manualTurn: 0 });
      expect(e.session.confirmedBox).toEqual({
        material: stone,
        dimensionId: overworld,
        box,
      });
      expect(e.session.clipboard?.blockCount).toBe(volume(box));
      expect(e.session.clipboard?.contents.kind).toBe("structure");
      expect(e.feedback.messages.at(-1)).toEqual({
        message: "copied",
        count: volume(box),
      });
      expect(begin).not.toHaveBeenCalled();
    }),
  );
});

it("preserves the clipboard, confirmed box, and flow on every over-limit copy path", async () => {
  await fc.assert(
    fc.property(
      cell,
      fc.integer({ min: 1, max: 100 }),
      fc.constantFrom("direct", "selection"),
      (from, extra, path) => {
        const e = setup();
        const previous = boxOf(cellOf(from), cellOf(from));
        const clip = structureClipboard(previous, () => stone);
        holdClipboard(e.session, clip);
        e.session.confirmBox(selectionOf(nether, previous, stone));
        const size = BUILD_SPEC.maxCopyVolume + extra;
        const box = boxOf(
          cellOf(from),
          cellOf({ ...from, x: from.x + size - 1 }),
        );
        if (path === "selection")
          e.session.confirmBox(selectionOf(overworld, box, stone));
        else {
          e.session.confirmBox(
            selectionOf(nether, previous, stone),
            "selected",
            { from: previous.min, to: previous.max },
          );
          e.session.replaceSelection(
            selectionOf(overworld, box, stone),
            { from: box.min, to: box.max },
            OVERWORLD_RANGE,
          );
        }
        const flow = e.session.flow;
        const confirmed = e.session.confirmedBox;
        const read = vi.spyOn(e.world, "stateAt");
        if (path === "direct") e.choose.execute({ playerId, kind: "copy" });
        else
          new CopySelection(
            e.repo,
            new CopyBox(e.repo, new FakeStructureStore(), e.feedback),
            e.feedback,
            { facingOf: () => "east" },
          ).execute({ playerId });
        expect(e.session.clipboard).toBe(clip);
        expect(e.session.confirmedBox).toBe(confirmed);
        expect(e.session.flow).toBe(flow);
        expect(read).not.toHaveBeenCalled();
        expect(e.feedback.messages.at(-1)).toEqual({
          message: "tooLarge",
          count: size,
        });
      },
    ),
  );
});

it("refuses Copy when the selection is not confirmed", async () => {
  await fc.assert(
    fc.property(cell, (from) => {
      const e = setup();
      const to = cellOf({ x: from.x + 1, y: from.y, z: from.z + 1 });
      const corners = {
        dimensionId: overworld,
        from: cellOf(from),
        to,
        material: stone,
      };
      for (const kind of [
        "idle",
        "point1",
        "baseHeight",
        "heightStep",
        "pasteAim",
      ] as const) {
        e.session.clearSelection();
        if (kind === "point1" || kind === "baseHeight")
          startAt(e.session, {
            dimensionId: overworld,
            cell: cellOf(from),
            material: stone,
          });
        if (kind === "baseHeight") e.session.tapAir(to, OVERWORLD_RANGE);
        if (kind === "heightStep") {
          selectBetween(e.session, corners);
          enterHeightStep(e.session, "gable");
        }
        if (kind === "pasteAim")
          e.session.completeCopy(
            selectionOf(overworld, boxOf(cellOf(from), to), stone),
            structureClipboard(boxOf(cellOf(from), to), () => stone),
          );
        const flow = e.session.flow;
        const clipboard = e.session.clipboard;
        expect(flow.kind).toBe(kind);
        e.choose.execute({ playerId, kind: "copy" });
        expect(e.feedback.messages.at(-1)?.message).toBe("noSelection");
        expect(e.session.flow).toBe(flow);
        expect(e.session.clipboard).toBe(clipboard);
      }
    }),
  );
});

it("utility Copy enters paste aiming from every prior flow and an oversized copy preserves them", async () => {
  await fc.assert(
    fc.property(cell, (from) => {
      const e = setup();
      const box = boxOf(
        cellOf(from),
        cellOf({ ...from, x: from.x + 1, z: from.z + 1 }),
      );
      const copy = new CopySelection(
        e.repo,
        new CopyBox(e.repo, new FakeStructureStore(), e.feedback),
        e.feedback,
        { facingOf: () => "east" },
      );
      const old = structureClipboard(
        boxOf(cellOf(from), cellOf(from)),
        () => stone,
      );
      for (const kind of [
        "idle",
        "point1",
        "selected",
        "heightStep",
        "pasteAim",
      ] as const) {
        const prepare = (confirmed: CellBox) => {
          e.session.confirmBox(selectionOf(overworld, confirmed, stone));
          if (kind === "pasteAim") {
            expect(e.session.resumePasteAim()).toBe(true);
            e.session.tapPaste(blockTapOf(overworld, box.min), 20, "north");
            e.session.rotatePaste();
          } else if (kind !== "idle") {
            e.session.confirmBox(
              selectionOf(overworld, confirmed, stone),
              "selected",
              { from: confirmed.min, to: confirmed.max },
            );
            if (confirmed === box) e.session.chooseTerrain("removeAbove");
            else e.session.chooseStairs("stairs");
            expect(e.session.backToAiming()).toBe(true);
            if (kind !== "point1") {
              e.session.tapAir(box.max, OVERWORLD_RANGE);
              e.session.confirmTappedSpan(OVERWORLD_RANGE);
            }
            if (kind === "heightStep") enterHeightStep(e.session, "hip");
          }
          expect(e.session.flow.kind).toBe(kind);
        };
        e.session.clearSelection();
        holdClipboard(e.session, old);
        prepare(box);
        copy.execute({ playerId });
        expect(e.session.flow).toEqual({ kind: "pasteAim", manualTurn: 0 });
        expect(e.session.clipboard).not.toBe(old);
        expect(e.session.clipboard).toMatchObject({
          size: { x: 2, y: 1, z: 2 },
          blockCount: volume(box),
          facing: "east",
          contents: { kind: "structure" },
        });
        const oversized = boxOf(
          cellOf(from),
          cellOf({
            ...from,
            x: from.x + BUILD_SPEC.maxCopyVolume,
          }),
        );
        prepare(oversized);
        const flow = e.session.flow;
        const clipboard = e.session.clipboard;
        const confirmed = e.session.confirmedBox;
        copy.execute({ playerId });
        expect(e.session.flow).toBe(flow);
        expect(e.session.clipboard).toBe(clipboard);
        expect(e.session.confirmedBox).toBe(confirmed);
      }
    }),
  );
});
