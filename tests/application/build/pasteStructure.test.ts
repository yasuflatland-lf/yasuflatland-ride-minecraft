import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { EndBuildSession } from "../../../src/application/build/endBuildSession";
import { HidePreview } from "../../../src/application/build/hidePreview";
import { PasteAt } from "../../../src/application/build/pasteAt";
import { PressGaps } from "../../../src/application/build/pressGaps";
import { ResolvePasteTarget } from "../../../src/application/build/resolvePasteTarget";
import { ShowPreview } from "../../../src/application/build/showPreview";
import { SyncGhosts } from "../../../src/application/build/syncGhosts";
import { AIR, blockStateOf } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { boxFromSize, cellBox, cellsOf } from "../../../src/domain/build/box";
import {
  borrowedClipboard,
  clipboardOf,
} from "../../../src/domain/build/clipboard/clipboard";
import { FACINGS } from "../../../src/domain/build/rotation/facing";
import { rotatedSize } from "../../../src/domain/build/rotation/quarterTurn";
import { selectionOf } from "../../../src/domain/build/selection";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { buildFixture } from "../../support/buildFixture";
import {
  cellKey,
  FakeGroundProbe,
  fakeSyncTapTarget,
  nether,
  overworld,
} from "./fakes";

const pastePlayerId = asPlayerId("paste");
const handle = structureHandle("clipboard");
const origin = fc
  .record({
    x: fc.integer({ min: -50, max: 50 }),
    y: fc.integer({ min: 0, max: 50 }),
    z: fc.integer({ min: -50, max: 50 }),
  })
  .map(cellOf);
const sizeArb = fc.record({
  x: fc.integer({ min: 1, max: 16 }),
  y: fc.integer({ min: 1, max: 16 }),
  z: fc.integer({ min: 1, max: 16 }),
});
function setup(anchor = cellOf({ x: 0, y: 1, z: 0 }), blockCount = 8) {
  const {
    world,
    repo,
    feedback,
    players,
    jobs,
    session,
    structures: store,
  } = buildFixture({ player: pastePlayerId });
  store.live.add(handle);
  const box = cellBox(
    anchor,
    cellOf({
      x: anchor.x + 1,
      y: anchor.y + 1,
      z: anchor.z + 1,
    }),
  );
  const selection = selectionOf(overworld, box, AIR);
  session.completeCopy(selection, {
    ...clipboardOf({ selection, facing: "east", handle }),
    blockCount,
  });
  const start = vi.spyOn(jobs, "start");
  const hide = vi.fn();
  const paste = new PasteAt(repo, world, feedback, store, players, { hide });
  const cmd = {
    playerId: pastePlayerId,
    dimensionId: overworld,
    target: { anchor, corner: anchor, box, turn: 0 as const },
  };
  return {
    repo,
    session,
    world,
    players,
    feedback,
    store,
    start,
    paste,
    cmd,
    hide,
  };
}

it("keeps target entities and history when the clipboard structure is missing", async () => {
  await fc.assert(
    fc.property(origin, sizeArb, (anchor, size) => {
      const e = setup(anchor);
      const box = boxFromSize(anchor, size);
      const selection = selectionOf(overworld, box, AIR);
      e.session.completeCopy(
        selection,
        clipboardOf({ selection, facing: "east", handle }),
      );
      e.store.live.delete(handle);
      const older = {
        dimensionId: overworld,
        box,
        handle: structureHandle("older"),
      };
      e.session.recordSnapshot(older);
      expect(
        e.paste.execute({ ...e.cmd, target: { ...e.cmd.target, box } }),
      ).toBe("refused");
      expect(e.feedback.messages).toEqual([{ message: "pasteFailed" }]);
      expect(e.store.calls.map((c) => c.kind)).toEqual(["canPlace"]);
      expect(e.session.takeUndo()).toEqual({
        kind: "snapshot",
        snapshot: older,
      });
      expect(e.session.hasHistory).toBe(false);
    }),
  );
});

it("clears the target and keeps the clipboard and manual turn", async () => {
  await fc.assert(
    fc.property(
      origin,
      origin,
      fc.constantFrom(overworld, nether),
      fc.constantFrom("minecraft:stone", "minecraft:oak_planks"),
      fc
        .record({
          x: fc.integer({ min: 1, max: 4 }),
          y: fc.integer({ min: 1, max: 4 }),
          z: fc.integer({ min: 1, max: 4 }),
        })
        .map(cellOf),
      fc.constantFrom(...FACINGS),
      fc.constantFrom(0, 1, 2, 3),
      (source, anchor, dimensionId, materialId, size, facing, turn) => {
        const e = setup(source);
        const material = blockStateOf(materialId);
        const sourceBox = boxFromSize(source, size);
        const selection = selectionOf(overworld, sourceBox, material);
        const clipboard = clipboardOf({ selection, facing, handle });
        e.session.completeCopy(selection, clipboard);
        const box = boxFromSize(anchor, rotatedSize(size, turn));
        const cmd = {
          ...e.cmd,
          dimensionId,
          target: { anchor, corner: anchor, box, turn },
        };
        e.session.tapPaste(blockTapOf(dimensionId, anchor, "up"), 0, facing);
        e.session.rotatePaste();
        expect(e.paste.execute(cmd)).toBe("pasted");
        expect(e.session.flow).toEqual({ kind: "pasteAim", manualTurn: 1 });
        expect(e.session.confirmedBox).toEqual(selection);
        expect(e.session.clipboard).toBe(clipboard);
        expect(e.store.live.has(handle)).toBe(true);
      },
    ),
  );
});

it("captures before replacement, records only after place, retains older snapshots and counts the clipboard", async () => {
  await fc.assert(
    fc.property(origin, fc.nat({ max: 100 }), (anchor, count) => {
      const e = setup(anchor, count);
      const old = structureHandle("older");
      e.store.live.add(old);
      e.session.recordSnapshot({
        dimensionId: overworld,
        box: e.cmd.target.box,
        handle: old,
      });
      for (const c of cellsOf(e.cmd.target.box))
        e.world.put(c, blockStateOf("minecraft:chest"));
      const record = vi.spyOn(e.session, "recordSnapshot");
      const place = vi.spyOn(e.store, "place");
      expect(e.paste.execute(e.cmd)).toBe("pasted");
      expect(e.store.calls[0]).toEqual({ kind: "canPlace", handle });
      const clear = e.store.calls.findIndex((c) => c.kind === "clearEntities");
      expect(e.store.calls.slice(0, clear)).toContainEqual({
        kind: "capture",
        dimensionId: overworld,
        box: e.cmd.target.box,
        ownerId: pastePlayerId,
        mode: "exact",
      });
      expect(e.store.calls[clear]).toEqual({
        kind: "clearEntities",
        dimensionId: overworld,
        box: e.cmd.target.box,
      });
      expect(e.store.calls.slice(clear + 1)).toContainEqual({
        kind: "place",
        turn: 0,
        handle,
        dimensionId: overworld,
        anchor,
      });
      expect(record.mock.invocationCallOrder[0]).toBeGreaterThan(
        place.mock.invocationCallOrder[0] ?? 0,
      );
      expect(e.session.takeUndo()).toEqual({
        kind: "snapshot",
        snapshot: {
          dimensionId: overworld,
          box: e.cmd.target.box,
          handle: structureHandle("fake_paste_1"),
          paste: true,
        },
      });
      expect(e.session.takeUndo()).toEqual({
        kind: "snapshot",
        snapshot: {
          dimensionId: overworld,
          box: e.cmd.target.box,
          handle: old,
        },
      });
      expect(e.feedback.messages).toEqual([
        { message: "editDoneCount", count },
      ]);
      expect(e.feedback.undoHints).toEqual([]);
      expect(e.session.isEditing).toBe(false);
      expect(e.start).not.toHaveBeenCalled();
    }),
  );
});

it("refuses any protected cell before touching structures", async () => {
  await fc.assert(
    fc.property(origin, fc.integer({ min: 0, max: 7 }), (anchor, index) => {
      const e = setup(anchor);
      const cells = [...cellsOf(e.cmd.target.box)];
      const protectedCell = cells[index];
      if (!protectedCell) throw new Error("Missing generated cell");
      e.world.protectedCells.add(cellKey(protectedCell));
      expect(e.paste.execute(e.cmd)).toBe("refused");
      expect(e.hide).not.toHaveBeenCalled();
      expect(e.feedback.messages.at(-1)?.message).toBe("pasteBlocked");
      expect(e.store.calls).toEqual([]);
      expect(e.session.flow.kind).toBe("pasteAim");
      expect(e.session.hasHistory).toBe(false);
    }),
  );
});

it.each(["idle", "noClipboard", "busy", "busyTerrain"] as const)(
  "does not touch structures for %s",
  (reason) => {
    const e = setup();
    if (reason === "idle") e.session.clearSelection();
    if (reason === "noClipboard") e.session.clearClipboard();
    if (reason === "busy") e.session.beginEdit();
    if (reason === "busyTerrain") e.session.beginEdit("terrain");
    const flow = e.session.flow;
    expect(e.paste.execute(e.cmd)).toBe(
      reason === "idle" ? "ignored" : "refused",
    );
    if (reason === "busy" || reason === "busyTerrain")
      expect(e.feedback.messages.at(-1)?.message).toBe(reason);
    expect(e.store.calls).toEqual([]);
    expect(e.session.flow).toBe(flow);
  },
);

it.each(["tooLarge", "unreadable", "place"] as const)(
  "preserves history and flow on %s failure",
  (failure) => {
    const e = setup();
    const older = {
      dimensionId: overworld,
      box: e.cmd.target.box,
      handle: structureHandle("older"),
    };
    e.store.live.add(older.handle);
    e.session.recordSnapshot(older);
    const flow = e.session.flow;
    const before = blockStateOf("minecraft:chest");
    e.world.put(e.cmd.target.anchor, before);
    if (failure === "place") {
      const place = e.store.place.bind(e.store);
      vi.spyOn(e.store, "place").mockImplementation((h, d, a) => {
        const result = place(h, d, a);
        if (h !== handle) return result;
        e.world.put(a, blockStateOf("minecraft:stone"));
        return false;
      });
    } else e.store.captureRefusal = failure;
    expect(e.paste.execute(e.cmd)).toBe("refused");
    expect(e.world.stateAt(overworld, e.cmd.target.anchor)).toEqual(before);
    if (failure === "place") {
      const failed = e.store.calls.findIndex(
        (c) => c.kind === "place" && c.handle === handle,
      );
      const restore = e.store.calls.findIndex(
        (c) => c.kind === "place" && c.handle !== handle,
      );
      expect(failed).toBeGreaterThanOrEqual(0);
      expect(restore).toBeGreaterThan(failed);
      expect(e.store.calls.slice(failed + 1, restore)).toContainEqual({
        kind: "clearEntities",
        dimensionId: overworld,
        box: e.cmd.target.box,
      });
    } else {
      expect(e.store.calls.map((c) => c.kind)).toEqual(["canPlace", "capture"]);
    }
    expect(e.store.live).toEqual(new Set([handle, older.handle]));
    expect(e.session.takeUndo()).toEqual({ kind: "snapshot", snapshot: older });
    expect(e.session.takeUndo()).toBe("nothingToUndo");
    expect(e.session.flow).toBe(flow);
    expect(e.feedback.messages.at(-1)?.message).toBe("pasteFailed");
    expect(e.feedback.undoHints).toEqual([]);
  },
);

it("lifts only an occupant buried by a non-open cell inside the pasted box", async () => {
  await fc.assert(
    fc.property(
      origin,
      fc.constantFrom("feet", "head", "outside", "dimension", "open", "absent"),
      (anchor, situation) => {
        const e = setup(anchor);
        const feet =
          situation === "head"
            ? cellOf({ ...anchor, y: anchor.y - 1 })
            : situation === "outside"
              ? cellOf({ ...anchor, x: anchor.x - 3 })
              : anchor;
        if (situation !== "absent")
          e.players.occupants.set(pastePlayerId, {
            dimensionId: situation === "dimension" ? nether : overworld,
            feet,
          });
        const place = e.store.place.bind(e.store);
        vi.spyOn(e.store, "place").mockImplementation((h, d, a) => {
          if (situation !== "open")
            e.world.put(
              situation === "outside" ? feet : anchor,
              blockStateOf("minecraft:stone"),
            );
          return place(h, d, a);
        });
        e.paste.execute(e.cmd);
        expect(e.players.moves.length).toBe(
          situation === "feet" || situation === "head" ? 1 : 0,
        );
        if (e.players.moves.length)
          expect(e.players.moves[0]?.cell.y).toBe(anchor.y + 1);
      },
    ),
  );
});

it("discards the clipboard and paste snapshot before removing the session, and tolerates repeated end", async () => {
  await fc.assert(
    fc.property(origin, (anchor) => {
      const e = setup(anchor);
      expect(e.paste.execute(e.cmd)).toBe("pasted");
      const snapshot = structureHandle("fake_paste_1");
      expect(e.store.live.has(snapshot)).toBe(true);
      const original = e.store.discard.bind(e.store);
      const discard = vi
        .spyOn(e.store, "discard")
        .mockImplementation((handle) => {
          expect(e.repo.get(pastePlayerId)).toBe(e.session);
          original(handle);
        });
      const end = new EndBuildSession(
        e.repo,
        new HidePreview([]),
        new PressGaps(),
      );
      end.execute(pastePlayerId);
      expect(discard).toHaveBeenCalledWith(handle);
      expect(discard).toHaveBeenCalledWith(snapshot);
      expect(e.store.live.has(snapshot)).toBe(false);
      expect(e.session.hasHistory).toBe(false);
      expect(e.repo.get(pastePlayerId)).toBeUndefined();
      end.execute(pastePlayerId);
      expect(discard).toHaveBeenCalledTimes(2);
      expect(e.store.live.size).toBe(0);
    }),
  );
});

it("discards only the oldest snapshot on the eleventh paste", () => {
  const e = setup();
  for (let i = 0; i <= BUILD_SPEC.undoDepth; i++) {
    expect(e.paste.execute(e.cmd)).toBe("pasted");
    expect(e.store.calls.filter((call) => call.kind === "discard")).toEqual(
      i < BUILD_SPEC.undoDepth
        ? []
        : [{ kind: "discard", handle: structureHandle("fake_paste_1") }],
    );
  }
  expect(e.store.live.has(handle)).toBe(true);
  e.session.clearHistory();
  expect(e.session.drainReleased()).toEqual(
    Array.from({ length: BUILD_SPEC.undoDepth }, (_, i) =>
      structureHandle(`fake_paste_${i + 2}`),
    ),
  );
});

const borrowedName = structureHandle("mystructure:house");
function setupBorrowed(
  anchor = cellOf({ x: 0, y: 1, z: 0 }),
  size = { x: 2, y: 2, z: 2 },
) {
  const e = setup(anchor);
  e.cmd.target.box = boxFromSize(anchor, size);
  e.store.live.add(borrowedName);
  e.store.sizes.set(borrowedName, size);
  e.repo.update(e.session, (s) =>
    s.loadStructure(
      borrowedClipboard({
        name: borrowedName,
        size,
        front: "south",
        lift: 0,
      }),
      undefined,
    ),
  );
  e.store.calls.length = 0;
  return e;
}
it("keeps target entities when a borrowed structure changes size", async () => {
  await fc.assert(
    fc.property(
      origin,
      sizeArb,
      fc.constantFrom("x", "y", "z"),
      (anchor, size, axis) => {
        const e = setupBorrowed(anchor, size);
        e.store.sizes.set(borrowedName, { ...size, [axis]: size[axis] + 1 });
        expect(e.paste.execute(e.cmd)).toBe("refused");
        expect(e.feedback.messages).toEqual([{ message: "pasteFailed" }]);
        expect(e.store.calls.map((c) => c.kind)).toEqual(["canPlace"]);
        expect(e.hide).not.toHaveBeenCalled();
        expect(e.session.hasHistory).toBe(false);
      },
    ),
  );
});

it("clears uncopyable cells only after placing a borrowed structure", () => {
  const { paste, cmd, store, repo, session } = setupBorrowed();
  expect(paste.execute(cmd)).toBe("pasted");
  repo.update(session, (s) => s.endPasting());
  expect(store.calls.map((c) => c.kind)).toEqual([
    "canPlace",
    "capture",
    "clearEntities",
    "place",
    "clearUncopyable",
  ]);
  expect(store.calls.at(-1)).toEqual({
    kind: "clearUncopyable",
    dimensionId: overworld,
    box: cmd.target.box,
  });
  expect(store.live.has(borrowedName)).toBe(true);
});
it("restores the snapshot without discarding a refused borrowed structure", () => {
  const { paste, cmd, store, feedback } = setupBorrowed();
  const attempt = store.place.bind(store);
  store.placeSucceeds = false;
  const place = vi.spyOn(store, "place").mockImplementationOnce((...args) => {
    const result = attempt(...args);
    store.placeSucceeds = true;
    return result;
  });
  expect(paste.execute(cmd)).toBe("refused");
  expect(store.calls.map((c) => c.kind)).toEqual([
    "canPlace",
    "capture",
    "clearEntities",
    "place",
    "clearEntities",
    "place",
    "discard",
  ]);
  const snapshot = store.calls.find((c) => c.kind === "discard")?.handle;
  expect(snapshot).toBeDefined();
  expect(snapshot).not.toBe(borrowedName);
  expect(place.mock.calls).toEqual([
    [borrowedName, overworld, cmd.target.anchor, 0, { x: 2, y: 2, z: 2 }],
    [snapshot, overworld, cmd.target.box.min],
  ]);
  expect(store.live.has(borrowedName)).toBe(true);
  expect(store.calls.some((c) => c.kind === "clearUncopyable")).toBe(false);
  expect(feedback.messages).toEqual([{ message: "pasteFailed" }]);
});
it("does not place or clear borrowed blocks after a snapshot refusal", () => {
  const { paste, cmd, store, feedback } = setupBorrowed();
  store.captureRefusal = "unreadable";
  expect(paste.execute(cmd)).toBe("refused");
  expect(store.calls.map((c) => c.kind)).toEqual(["canPlace", "capture"]);
  expect(feedback.messages).toEqual([{ message: "pasteFailed" }]);
});
it("skips world cleanup for an owned clipboard", () => {
  const { paste, cmd, store } = setup();
  const place = vi.spyOn(store, "place");
  expect(paste.execute(cmd)).toBe("pasted");
  expect(place.mock.calls).toEqual([[handle, overworld, cmd.target.anchor, 0]]);
  expect(store.calls.some((c) => c.kind === "clearUncopyable")).toBe(false);
});

it("hides before capture and shows the same spot on refresh after engine refusal", () => {
  const { repo, session, world, feedback, store, paste, cmd, hide } =
    setupBorrowed();
  for (let i = 0; i < BUILD_SPEC.modeEnterTicks; i++)
    session.tickMode({ holding: true });
  session.standPaste({
    cell: cmd.target.anchor,
    dimensionId: overworld,
    facing: "north",
  });
  const blocks = [
    {
      cell: cellOf({ x: 0, y: 0, z: 0 }),
      look: "white",
      shape: "cube",
      side: "south",
    },
  ] as const;
  const show = vi.fn(() => "whole" as const);
  const resolve = new ResolvePasteTarget(repo, new FakeGroundProbe());
  const preview = new ShowPreview(
    repo,
    feedback,
    { aim: () => undefined, dimensionOf: () => overworld },
    resolve,
    fakeSyncTapTarget(),
    world,
    new SyncGhosts({ ghostsOf: () => blocks }, { show, hide }),
  );
  const result = resolve.execute({
    playerId: pastePlayerId,
    dimensionId: overworld,
    tick: 0,
  });
  if (result.kind !== "target") throw new Error("Missing target");
  preview.refresh(pastePlayerId, 0);
  const capture = vi.spyOn(store, "capture");
  vi.spyOn(store, "place").mockReturnValueOnce(false);
  expect(paste.execute({ ...cmd, target: result.target })).toBe("refused");
  expect(hide).toHaveBeenCalledWith(pastePlayerId);
  expect(show).toHaveBeenCalledBefore(hide);
  expect(hide).toHaveBeenCalledBefore(capture);
  preview.refresh(pastePlayerId, 1);
  expect(show).toHaveBeenCalledTimes(2);
  expect(show.mock.calls.at(1)).toEqual(show.mock.calls.at(0));
});
