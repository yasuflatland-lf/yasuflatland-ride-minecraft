import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { PasteAt } from "../../../src/application/build/pasteAt";
import type { StandReader } from "../../../src/application/build/ports/stand";
import { PressPasteAim } from "../../../src/application/build/pressPasteAim";
import { ResolvePasteTarget } from "../../../src/application/build/resolvePasteTarget";
import { UndoEdit } from "../../../src/application/build/undoEdit";
import { AIR } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { cellBox, cellsOf } from "../../../src/domain/build/box";
import {
  borrowedClipboard,
  pasteTarget,
} from "../../../src/domain/build/clipboard/clipboard";
import { turnBetween } from "../../../src/domain/build/rotation/facing";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import type { BlockFace } from "../../../src/domain/shared/blockFace";
import { cellOf } from "../../../src/domain/shared/cells";
import { cell } from "../../support/arbitraries";
import {
  holdClipboard,
  structureClipboard,
} from "../../support/buildClipboard";
import { buildFixture } from "../../support/buildFixture";
import {
  aimLiveHeight,
  enterHeightStep,
  enterStairContents,
  enterTerrainConfirm,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { playerId, stone } from "../../support/buildValues";
import { undoRecord } from "../../support/undoRecord";
import { cellKey, FakeBuildPlayers, FakeGroundProbe, nether } from "./fakes";

const face = fc.constantFrom<BlockFace>(
  "up",
  "down",
  "north",
  "south",
  "east",
  "west",
);
const tick = fc.integer({ min: 0, max: 10000 });

function setup(
  block: { x: number; y: number; z: number },
  face: BlockFace,
  tick: number,
) {
  const { world, structures, repo, feedback, jobs, session } = buildFixture();
  const paste = new PasteAt(
    repo,
    world,
    feedback,
    structures,
    new FakeBuildPlayers(),
    { hide: () => {} },
  );
  const ground = new FakeGroundProbe();
  const standOf = vi.fn<StandReader["standOf"]>();
  const press = new PressPasteAim(
    repo,
    paste,
    feedback,
    new ResolvePasteTarget(repo, ground),
    { facingOf: () => "east" },
    { standOf },
  );
  const clipboard = structureClipboard(
    cellBox(cellOf(block), cellOf({ ...block, x: block.x + 1 })),
    () => stone,
    structures,
  );
  holdClipboard(session, clipboard);
  expect(session.resumePasteAim()).toBe(true);
  const tap = blockTapOf(nether, cellOf(block), face);
  const setTarget = () => press.tap({ playerId, tap, tick, quietTicks: 0 });
  setTarget();
  const clearTarget = () => session.pasted();
  const target = pasteTarget(
    clipboard,
    { ...tap, facing: "east" },
    turnBetween(clipboard.facing, "east"),
  );
  const start = vi.spyOn(structures, "place");
  const execute = (
    sneaking = true,
    intent?: "wand" | "place",
    quietTicks = Infinity,
  ) => {
    return press.execute({
      playerId,
      dimensionId: nether,
      quietTicks,
      tick,
      sneaking,
      intent,
    });
  };
  return {
    press,
    standOf,
    repo,
    ground,
    structures,
    session,
    world,
    feedback,
    jobs,
    clipboard,
    setTarget,
    clearTarget,
    target,
    start,
    execute,
  };
}

it("confirms on the tap tick in the spot dimension and probes ground again", async () => {
  await fc.assert(
    fc.property(cell, face, tick, (block, face, tick) => {
      const e = setup(block, face, tick);
      expect(e.press.hasTarget(playerId, tick)).toBe(true);
      e.ground.topOf = (_x, _z, fromY) => fromY - 2;
      expect(e.press.confirm({ playerId, tick })).toBe("pasted");
      expect(e.start).toHaveBeenCalledExactlyOnceWith(
        e.clipboard.contents.handle,
        nether,
        { ...e.target.anchor, y: e.target.anchor.y - 1 },
        0,
      );
      expect(e.press.hasTarget(playerId, tick)).toBe(false);
    }),
  );
});

it("prompts for a tap when confirming without a spot, outside aiming or without a clipboard", () => {
  const e = setup({ x: 0, y: 60, z: 0 }, "up", 0);
  e.clearTarget();
  for (const clear of [
    () => {},
    () => e.session.startNewCopy(),
    () => e.session.endPasting(),
  ]) {
    clear();
    expect(e.press.hasTarget(playerId, 0)).toBe(false);
    expect(e.press.confirm({ playerId, tick: 0 })).toBe("ignored");
    expect(e.feedback.messages.at(-1)?.message).toBe("pasteTapPosition");
  }
  expect(e.start).not.toHaveBeenCalled();
});

it("keeps the clipboard and spot on a protected cell or missing ground", async () => {
  await fc.assert(
    fc.property(cell, face, tick, (block, face, tick) => {
      const e = setup(block, face, tick);
      const flow = e.session.flow;
      e.world.protectedCells.add(cellKey(e.target.anchor));
      expect(e.press.confirm({ playerId, tick })).toBe("refused");
      expect(e.feedback.messages.at(-1)?.message).toBe("pasteBlocked");
      expect(e.session.flow).toBe(flow);
      expect(e.session.clipboard).toBe(e.clipboard);
      e.ground.topOf = () => undefined;
      expect(e.press.confirm({ playerId, tick })).toBe("refused");
      expect(e.feedback.messages.at(-1)?.message).toBe("noGround");
      expect(e.press.hasTarget(playerId, tick)).toBe(false);
      expect(e.session.flow).toBe(flow);
      expect(e.session.clipboard).toBe(e.clipboard);
      expect(e.start).not.toHaveBeenCalled();
    }),
  );
});

it("pastes at the tapped anchor and creates one undo record", async () => {
  await fc.assert(
    fc.property(cell, face, tick, (block, face, tick) => {
      const e = setup(block, face, tick);
      expect(e.execute()).toBe("pasted");
      expect(e.start).toHaveBeenCalledTimes(1);
      expect(e.start.mock.calls[0]).toEqual([
        e.clipboard.contents.handle,
        nether,
        e.target.anchor,
        0,
      ]);
      expect(e.session.flow).toEqual({ kind: "pasteAim", manualTurn: 0 });
      e.jobs.step(0);
      for (const at of cellsOf(e.target.box))
        expect(e.world.stateAt(nether, at)).toEqual(stone);
      expect(e.session.takeUndo()).toMatchObject({
        kind: "snapshot",
        snapshot: { dimensionId: nether, box: e.target.box },
      });
      expect(undoRecord(e.session.takeUndo())).toBe("nothingToUndo");
    }),
  );
});

it("ignores selection flows and missing sessions", async () => {
  await fc.assert(
    fc.property(cell, face, tick, (block, face, tick) => {
      const e = setup(block, face, tick);
      const corners = {
        dimensionId: nether,
        from: cellOf(block),
        to: cellOf({ ...block, x: block.x + 2, z: block.z + 2 }),
        material: stone,
      };
      for (const kind of [
        "idle",
        "point1",
        "selected",
        "heightStep",
      ] as const) {
        e.session.clearSelection();
        if (kind === "point1")
          startAt(e.session, {
            dimensionId: nether,
            cell: corners.from,
            material: stone,
          });
        if (kind === "selected" || kind === "heightStep")
          selectBetween(e.session, corners);
        if (kind === "heightStep") enterHeightStep(e.session, "hip");
        const flow = e.session.flow;
        expect(e.execute()).toBe("ignored");
        expect(e.session.flow).toEqual(flow);
      }
      e.repo.remove(playerId);
      expect(e.execute()).toBe("ignored");
      expect(e.repo.get(playerId)).toBeUndefined();
      expect(e.feedback.messages).toEqual([]);
      expect(e.start).not.toHaveBeenCalled();
    }),
  );
});

it("refuses protected volumes and busy jobs without queuing", async () => {
  await fc.assert(
    fc.property(
      cell,
      face,
      tick,
      fc.constantFrom(undefined, "edit", "terrain"),
      (block, face, tick, run) => {
        const e = setup(block, face, tick);
        const flow = e.session.flow;
        if (run) e.session.beginEdit(run);
        else
          e.world.protectedCells.add(
            cellKey({ ...e.target.anchor, x: e.target.anchor.x + 1 }),
          );
        expect(e.execute()).toBe("refused");
        expect(e.session.flow).toEqual(flow);
        expect(e.feedback.messages.at(-1)?.message).toBe(
          run === "terrain" ? "busyTerrain" : run ? "busy" : "pasteBlocked",
        );
        expect(e.start).not.toHaveBeenCalled();
        e.jobs.step(0);
        expect(e.world.writes).toBe(0);
        if (run)
          e.session.finishEdit({ dimensionId: nether, changes: [] }, "undo");
        else e.world.protectedCells.clear();
        expect(e.execute()).toBe("pasted");
        expect(e.start).toHaveBeenCalledTimes(1);
      },
    ),
  );
});

it("can paste at the same anchor after undo clears the next target", async () => {
  await fc.assert(
    fc.property(
      cell,
      face,
      tick,
      fc.integer({ min: 0, max: BUILD_SPEC.pasteRepeatTicks - 1 }),
      (block, face, tick, delta) => {
        const e = setup(block, face, tick);
        expect(e.execute()).toBe("pasted");
        e.jobs.step(0);
        const flow = e.session.flow;
        expect(e.execute(true, "wand", delta)).toBe("ignored");
        expect(e.session.flow).toEqual(flow);
        expect(e.start).toHaveBeenCalledTimes(1);
        new UndoEdit(
          e.repo,
          e.feedback,
          e.jobs,
          e.world,
          e.structures,
          {
            warn: () => {},
          },
          new FakeBuildPlayers(),
        ).execute({ playerId });
        expect(e.session.flow).toEqual({
          kind: "pasteAim",
          manualTurn: 0,
        });
        expect(e.session.clipboard).toBe(e.clipboard);
        e.jobs.step(1);
        expect(e.world.stateAt(nether, e.target.anchor)).toBe(AIR);
        expect(e.session.hasHistory).toBe(false);
        e.setTarget();
        expect(e.execute()).toBe("pasted");
        e.jobs.step(2);
        expect(e.start).toHaveBeenCalledTimes(3);
        expect(e.session.takeUndo()).toMatchObject({
          kind: "snapshot",
          snapshot: { dimensionId: nether },
        });
        expect(undoRecord(e.session.takeUndo())).toBe("nothingToUndo");
      },
    ),
  );
});

it("never writes for a plain press with or without a tap", async () => {
  await fc.assert(
    fc.property(
      cell,
      face,
      tick,
      fc.integer({ min: 0, max: 2 }),
      (block, face, tick, kind) => {
        const e = setup(block, face, tick);
        if (kind === 0) e.clearTarget();
        if (kind === 1) e.session.rotatePaste();
        const capture = vi.spyOn(e.structures, "capture");
        const flow = e.session.flow;
        expect(e.execute(false)).toBe("menu");
        expect(e.session.flow).toEqual(flow);
        expect(e.session.isEditing).toBe(false);
        e.jobs.step(0);
        expect(e.start).not.toHaveBeenCalled();
        expect(capture).not.toHaveBeenCalled();
        expect(e.world.writes).toBe(0);
      },
    ),
  );
});

it("reports a missing target for a sneak press", async () => {
  await fc.assert(
    fc.property(cell, face, tick, fc.boolean(), (block, face, tick, rotate) => {
      const e = setup(block, face, tick);
      e.clearTarget();
      if (rotate) e.session.rotatePaste();
      expect(e.execute(true)).toBe("ignored");
      expect(e.feedback.messages).toEqual([{ message: "pasteTapPosition" }]);
      expect(e.start).not.toHaveBeenCalled();
    }),
  );
});

it("resumes a selected clipboard on the first Place and requires a block tap before placing", () => {
  const block = cellOf({ x: 3, y: 60, z: 1 });
  const e = setup(block, "up", 0);
  e.session.clearSelection();
  selectBetween(e.session, {
    dimensionId: nether,
    from: block,
    to: cellOf({ ...block, x: block.x + 1, z: block.z + 1 }),
    material: stone,
  });
  expect(e.execute(false, "place")).toBe("aiming");
  expect(e.feedback.messages).toEqual([{ message: "pasteTapPosition" }]);
  expect(e.start).not.toHaveBeenCalled();
  expect(e.execute(false, "place")).toBe("ignored");
  e.setTarget();
  expect(e.execute(false, "place")).toBe("pasted");
  expect(e.start).toHaveBeenCalledTimes(1);
});

it("place hints without starting a paste during selection work or without a clipboard", async () => {
  await fc.assert(
    fc.property(
      cell,
      face,
      tick,
      fc.boolean(),
      (block, face, tick, sneaking) => {
        const e = setup(block, face, tick);
        const corners = {
          dimensionId: nether,
          from: cellOf(block),
          to: cellOf({ ...block, x: block.x + 1, z: block.z + 1 }),
          material: stone,
        };
        const row = { ...corners, to: cellOf({ ...block, x: block.x + 1 }) };
        for (const kind of [
          "point1",
          "baseHeight",
          "heightStep",
          "stairAim",
          "stairContents",
          "terrainConfirm",
        ] as const) {
          e.session.clearSelection();
          if (kind === "point1")
            startAt(e.session, {
              dimensionId: nether,
              cell: corners.from,
              material: stone,
            });
          else if (kind === "baseHeight")
            aimLiveHeight(e.session, { ...corners, height: 1 });
          else {
            selectBetween(
              e.session,
              kind === "stairAim" || kind === "stairContents" ? row : corners,
            );
            if (kind === "heightStep") enterHeightStep(e.session, "hip");
            if (kind === "terrainConfirm")
              enterTerrainConfirm(e.session, "fillBelow");
            if (kind === "stairAim") e.session.chooseStairs("stairs");
            if (kind === "stairContents")
              enterStairContents(
                e.session,
                "stairs",
                cellOf({ ...block, y: block.y + 1, z: block.z - 1 }),
              );
          }
          const flow = e.session.flow;
          expect(e.execute(sneaking, "place")).toBe("ignored");
          expect(e.session.flow).toBe(flow);
          expect(e.feedback.messages.at(-1)?.message).toBe("pasteInactive");
        }
        e.session.clearClipboard();
        e.session.clearSelection();
        selectBetween(e.session, corners);
        expect(e.execute(sneaking, "place")).toBe("ignored");
        expect(e.feedback.messages.at(-1)?.message).toBe("pasteInactive");
        e.repo.remove(playerId);
        expect(e.execute(sneaking, "place")).toBe("ignored");
        expect(e.repo.get(playerId)).toBeUndefined();
        expect(e.feedback.messages.at(-1)?.message).toBe("pasteInactive");
        const empty = e.repo.getOrCreate(playerId);
        expect(empty.flow.kind).toBe("idle");
        expect(e.execute(sneaking, "place")).toBe("ignored");
        expect(e.feedback.messages.at(-1)?.message).toBe("pasteInactive");
        expect(e.start).not.toHaveBeenCalled();
        expect(e.ground.calls).toEqual([]);
        expect(e.world.writes).toBe(0);
      },
    ),
  );
});

it("place and sneak wand share placement, refusals, and missing targets", async () => {
  await fc.assert(
    fc.property(
      cell,
      face,
      tick,
      fc.boolean(),
      (block, face, tick, sneaking) => {
        for (const scenario of [
          "pasted",
          "protected",
          "busy",
          "noGround",
          "noTarget",
          "limit",
        ] as const) {
          const wand = setup(block, face, tick);
          const place = setup(block, face, tick);
          for (const e of [wand, place]) {
            e.session.rotatePaste();
            if (scenario === "protected")
              vi.spyOn(e.world, "mayEdit").mockReturnValue(false);
            if (scenario === "busy") e.session.beginEdit();
            if (scenario === "noGround") e.ground.topOf = () => undefined;
            if (scenario === "noTarget") e.clearTarget();
            if (scenario === "limit")
              vi.spyOn(e.structures, "capture").mockReturnValue("tooLarge");
          }
          const result = wand.execute(true, "wand");
          expect(place.execute(sneaking, "place")).toBe(result);
          expect(result).toBe(
            scenario === "pasted"
              ? "pasted"
              : scenario === "noTarget"
                ? "ignored"
                : "refused",
          );
          expect(place.start.mock.calls).toEqual(wand.start.mock.calls);
          expect(place.session.flow).toEqual(wand.session.flow);
          expect(place.feedback.messages).toEqual(wand.feedback.messages);
          expect(place.feedback.undoHints).toEqual(wand.feedback.undoHints);
          expect(place.world.writes).toBe(wand.world.writes);
        }
      },
    ),
  );
});

it("applies the manual turn and preserves it after placement", async () => {
  await fc.assert(
    fc.property(cell, tick, (block, tick) => {
      const e = setup(block, "up", tick);
      expect(e.session.rotatePaste()).toBe(true);
      expect(e.execute(false, "place")).toBe("pasted");
      expect(e.start.mock.calls.map((call) => call.slice(2))).toEqual([
        [
          pasteTarget(
            e.clipboard,
            {
              dimensionId: nether,
              cell: cellOf(block),
              face: "up",
              facing: "east",
            },
            1,
          ).anchor,
          1,
        ],
      ]);
      expect(e.session.flow).toEqual({ kind: "pasteAim", manualTurn: 1 });
      expect(e.execute()).toBe("ignored");
    }),
  );
});

it.each(["place", "wand"] as const)(
  "moves a front target on every tap and confirms with %s",
  (intent) => {
    fc.assert(
      fc.property(
        cell,
        cell,
        face,
        fc.boolean(),
        (first, second, side, owned) => {
          const e = setup(first, side, 100);
          const clip = borrowedClipboard({
            name: e.clipboard.contents.handle,
            size: e.clipboard.size,
            front: "south",
            lift: 0,
          });
          const clipboard = owned
            ? { ...clip, contents: e.clipboard.contents }
            : clip;
          e.session.loadStructure(clipboard, undefined);
          const tap = blockTapOf(nether, cellOf(first), side);
          const spots = [
            { cell: cellOf(first), dimensionId: nether, facing: "north" },
            { cell: cellOf(second), dimensionId: nether, facing: "east" },
          ] as const;
          for (const [index, spot] of spots.entries()) {
            e.standOf.mockReturnValueOnce(spot);
            expect(
              e.press.tap({
                playerId,
                tap,
                tick: index * 100,
                quietTicks: index * 100,
              }),
            ).toBe("ignored");
            expect(e.session.flow).toMatchObject({ spot });
            expect(e.start).not.toHaveBeenCalled();
          }
          expect(e.execute(intent === "wand", intent, 8)).toBe("ignored");
          expect(e.execute(intent === "wand", intent, 9)).toBe("pasted");
          expect(e.start).toHaveBeenCalledTimes(1);
          expect(e.session.flow).not.toHaveProperty("spot");
          e.session.standPaste(spots[0]);
          new UndoEdit(
            e.repo,
            e.feedback,
            e.jobs,
            e.world,
            e.structures,
            { warn: () => {} },
            new FakeBuildPlayers(),
          ).execute({ playerId });
          expect(e.session.flow).not.toHaveProperty("spot");
          expect(e.session.clipboard).toBe(clipboard);
        },
      ),
    );
  },
);

it("still confirms a copied corner on a deliberate retap", () => {
  fc.assert(
    fc.property(cell, face, (block, side) => {
      const e = setup(block, side, 0);
      expect(
        e.press.tap({
          playerId,
          tap: blockTapOf(nether, cellOf(block), side),
          tick: 100,
          quietTicks: 100,
        }),
      ).toBe("pasted");
      expect(e.start).toHaveBeenCalledTimes(1);
    }),
  );
});

it("prompts for a structure spot on resume and both confirmation paths", () => {
  const e = setup({ x: 0, y: 64, z: 0 }, "up", 0);
  e.session.loadStructure(
    borrowedClipboard({
      name: e.clipboard.contents.handle,
      size: e.clipboard.size,
      front: "south",
      lift: 0,
    }),
    undefined,
  );
  e.session.clearSelection();
  expect(e.execute(false, "place")).toBe("aiming");
  expect(e.press.confirm({ playerId, tick: 0 })).toBe("ignored");
  expect(e.execute(false, "place")).toBe("ignored");
  expect(e.feedback.messages).toEqual(
    Array(3).fill({ message: "placeTapPosition" }),
  );
});

it.each([true, false])(
  "refuses confirmation during reading with spot=%s",
  (hasSpot) => {
    const block = { x: 0, y: 64, z: 0 };
    const e = setup(block, "up", 0);
    const clipboard = borrowedClipboard({
      name: e.clipboard.contents.handle,
      size: e.clipboard.size,
      front: undefined,
      lift: 0,
    });
    e.session.loadStructure(
      clipboard,
      hasSpot
        ? { cell: cellOf(block), dimensionId: nether, facing: "east" }
        : undefined,
    );
    const flow = e.session.flow;
    expect(e.press.hasTarget(playerId, 0)).toBe(false);
    expect(e.execute(false, "wand")).toBe("menu");
    expect(e.execute(true, "wand")).toBe("refused");
    expect(e.execute(false, "place")).toBe("refused");
    expect(e.press.confirm({ playerId, tick: 0 })).toBe("refused");
    expect(e.feedback.messages).toEqual(
      Array(3).fill({ message: "structureReading" }),
    );
    expect(e.session.flow).toBe(flow);
    expect(e.session.clipboard).toBe(clipboard);
    expect(e.start).not.toHaveBeenCalled();
  },
);
