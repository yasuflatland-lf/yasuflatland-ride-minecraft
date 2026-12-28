import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import {
  reportCaptureRefusal,
  reportEditCompletion,
  SnapshotEdit,
} from "../../../src/application/build/snapshotEdit";
import { AIR } from "../../../src/domain/build/blockState";
import { cellBox, cellsOf } from "../../../src/domain/build/box";
import type { EditKind } from "../../../src/domain/build/edit/change";
import { selectionOf } from "../../../src/domain/build/selection";
import { BuildSession } from "../../../src/domain/build/session";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { cellIn } from "../../support/arbitraries";
import { structureClipboard } from "../../support/buildClipboard";
import { buildFixture } from "../../support/buildFixture";
import { holdClipboard } from "../../support/buildSession";
import { playerId } from "../../support/buildValues";
import { overworld as dimensionId, FakeFeedback } from "./fakes";

// Each snapshot enumerates every cell between the two sampled corners.
const near = cellIn(3);
const boxes = fc.tuple(near, near).map(([a, b]) => cellBox(a, b));
const box = cellBox(cellOf({ x: 0, y: 0, z: 0 }), cellOf({ x: 1, y: 0, z: 0 }));

function setup() {
  const { structures, feedback } = buildFixture();
  const session = new BuildSession(playerId);
  const edit = new SnapshotEdit(session, structures, feedback, {
    dimensionId,
    playerId,
  });
  return { session, structures, feedback, edit };
}

it("checks cells in box order and stops at the first refusal", async () => {
  await fc.assert(
    fc.property(
      boxes,
      fc.option(fc.nat(), { nil: undefined }),
      (box, index) => {
        const { edit, structures } = setup();
        const cells = [...cellsOf(box)];
        const blocked = index === undefined ? undefined : index % cells.length;
        let checked = 0;
        const allows = vi.fn(() => checked++ !== blocked);
        const refuse = vi.fn();
        expect(
          edit.preflight(box, { allows, busy: "alreadyChecked" }, refuse),
        ).toBe(blocked === undefined ? undefined : "blocked");
        expect(allows.mock.calls).toEqual(
          cells
            .slice(0, blocked === undefined ? cells.length : blocked + 1)
            .map((cell) => [cell]),
        );
        expect(refuse).toHaveBeenCalledTimes(blocked === undefined ? 0 : 1);
        expect(structures.calls).toEqual([]);
      },
    ),
  );
});

it.each([
  ["beforeProtection", false, "busy", 0, "edit"],
  ["beforeProtection", false, "busy", 0, "terrain"],
  ["afterProtection", false, "blocked", 1, "edit"],
  ["afterProtection", true, "busy", 2, "edit"],
  ["afterProtection", true, "busy", 2, "terrain"],
  ["alreadyChecked", true, undefined, 2, "edit"],
] as const)(
  "checks busy %s with protection allowed %s",
  (busy, allowed, result, checks, run) => {
    const { edit, session, feedback } = setup();
    session.beginEdit(run);
    const allows = vi.fn(() => allowed);
    const refuse = vi.fn();
    expect(edit.preflight(box, { allows, busy }, refuse)).toBe(result);
    expect(allows).toHaveBeenCalledTimes(checks);
    expect(refuse).toHaveBeenCalledTimes(result === "blocked" ? 1 : 0);
    expect(feedback.messages).toEqual(
      result === "busy"
        ? [
            {
              message: run === "terrain" ? "busyTerrain" : "busy",
              count: undefined,
            },
          ]
        : [],
    );
  },
);

it("captures exact snapshots and forwards the store's refusal", async () => {
  await fc.assert(
    fc.property(
      boxes,
      fc.constantFrom(undefined, "tooLarge", "unreadable"),
      (box, refusal) => {
        const { edit, structures } = setup();
        structures.captureRefusal = refusal;
        const refuse = vi.fn();
        const handle = edit.captureExact(box, refuse);
        expect(structures.calls).toEqual([
          {
            kind: "capture",
            dimensionId,
            box,
            ownerId: playerId,
            mode: "exact",
          },
        ]);
        if (refusal) {
          expect(handle).toBeUndefined();
          expect(refuse).toHaveBeenCalledExactlyOnceWith(refusal);
        } else {
          expect([...structures.live]).toEqual([handle]);
          expect(refuse).not.toHaveBeenCalled();
        }
      },
    ),
  );
});

it("reports each capture refusal with exactly one message and no other feedback", async () => {
  await fc.assert(
    fc.property(fc.nat(), (count) => {
      for (const message of ["tooLarge", "rotateTooLarge"] as const) {
        const tooLarge = { message, count };
        for (const [reason, expected] of [
          ["tooLarge", { message, count }],
          ["unreadable", { message: "copyUnreadable" }],
        ] as const) {
          const feedback = new FakeFeedback();
          const showMessage = vi.spyOn(feedback, "showMessage");
          reportCaptureRefusal(feedback, playerId, reason, tooLarge);
          expect(showMessage.mock.calls).toStrictEqual([[playerId, expected]]);
          expect(feedback.messages).toStrictEqual([expected]);
          expect(feedback.undoHints).toEqual([]);
          expect(feedback.sizes).toEqual([]);
          expect(feedback.aimingSizes).toEqual([]);
          expect(feedback.modes).toEqual([]);
          expect(feedback.previews).toEqual([]);
        }
      }
    }),
  );
});

it("commits the snapshot and queues the evicted handle for release", () => {
  const { edit, session, structures } = setup();
  const handles = Array.from({ length: BUILD_SPEC.undoDepth + 1 }, (_, i) =>
    structureHandle(`snapshot_${i}`),
  );
  for (const handle of handles) {
    edit.commit({ box, handle, paste: true });
  }
  expect(session.drainReleased()).toEqual([handles[0]]);
  expect(structures.calls).toEqual([]);
  expect(session.takeUndo()).toEqual({
    kind: "snapshot",
    snapshot: { box, handle: handles.at(-1), dimensionId, paste: true },
  });
});

it("discards the snapshot and any paired handle only after restoration succeeds", async () => {
  await fc.assert(
    fc.property(
      boxes,
      fc.boolean(),
      fc.constantFrom("cut", "rotate", "pasteOrUndo"),
      (box, placed, operation) => {
        const { edit, structures } = setup();
        const snapshot = structureHandle("snapshot");
        const source = structureHandle("source");
        structures.live.add(snapshot);
        structures.live.add(source);
        structures.placeSucceeds = placed;
        const options =
          operation === "cut"
            ? ({
                clearEntities: false,
                discardWithSnapshot: source,
              } as const)
            : operation === "rotate"
              ? { discardWithSnapshot: source }
              : undefined;
        expect(edit.rollback(box, snapshot, options)).toBe(placed);
        const retained = !placed;
        expect(structures.calls).toEqual([
          ...(operation === "cut"
            ? []
            : [{ kind: "clearEntities", dimensionId, box }]),
          {
            kind: "place",
            dimensionId,
            anchor: box.min,
            handle: snapshot,
            turn: 0,
          },
          ...(retained || operation === "pasteOrUndo"
            ? []
            : [{ kind: "discard", handle: source }]),
          ...(retained ? [] : [{ kind: "discard", handle: snapshot }]),
        ]);
        expect(structures.live.has(snapshot)).toBe(retained);
      },
    ),
  );
});

it("reports the changed and skipped counts and spends the hint only on a qualifying completion", async () => {
  await fc.assert(
    fc.property(
      fc.oneof(fc.constant(0), fc.nat()),
      fc.oneof(fc.constant(0), fc.nat()),
      fc.constantFrom<EditKind>("undoable", "undo", "irreversible"),
      fc.boolean(),
      fc.boolean(),
      (count, skipped, kind, idle, hasHistory) => {
        const { session, feedback, edit } = setup();
        if (!idle)
          holdClipboard(
            session,
            selectionOf(dimensionId, box, AIR),
            structureClipboard(box),
          );
        if (hasHistory)
          edit.commit({ box, handle: structureHandle("history") });
        reportEditCompletion(session, feedback, playerId, kind, count, skipped);
        const offered = kind === "undoable" && idle && hasHistory;
        const partial = kind === "undo" && skipped > 0;
        expect(feedback.undoHints).toEqual(
          offered && count > 0 ? [playerId] : [],
        );
        expect(feedback.messages).toEqual([
          partial
            ? { message: "undoDonePartial", count, skippedCount: skipped }
            : {
                message:
                  kind === "undo"
                    ? "undoDone"
                    : offered
                      ? "editDone"
                      : "editDoneCount",
                count,
              },
        ]);
        session.clearSelection();
        edit.commit({ box, handle: structureHandle("later") });
        reportEditCompletion(session, feedback, playerId, "undoable", 1, 0);
        reportEditCompletion(session, feedback, playerId, "undoable", 1, 0);
        expect(feedback.undoHints).toEqual([playerId]);
      },
    ),
  );
});
