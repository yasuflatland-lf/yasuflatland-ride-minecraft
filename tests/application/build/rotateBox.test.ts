import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { EditJobs } from "../../../src/application/build/editJobs";
import { PressUndo } from "../../../src/application/build/pressUndo";
import { RotateBox } from "../../../src/application/build/rotateBox";
import { RotateSelection } from "../../../src/application/build/rotateSelection";
import { StepBackSelection } from "../../../src/application/build/stepBackSelection";
import { UndoEdit } from "../../../src/application/build/undoEdit";
import { blockStateOf } from "../../../src/domain/build/blockState";
import {
  type CellBox,
  cellBox,
  cellsOf,
  contains,
  sameBox,
  volume,
} from "../../../src/domain/build/box";
import { planRotationAboutCenter } from "../../../src/domain/build/rotation/rotateBox";
import { selectionOf } from "../../../src/domain/build/selection";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { selectionBoxOf } from "../../../src/test-pack/scenarios/support/buildSelection";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { cell, WORLD_Y } from "../../support/arbitraries";
import { tappedSelection } from "../../support/buildSelection";
import { selectBetween, startAt } from "../../support/buildSession";
import {
  cellKey,
  FakeBuildPlayers,
  FakeFeedback,
  FakeSessions,
  FakeWorld,
  nether,
  overworld,
} from "./fakes";
import { FakeStructureStore } from "./fakes/structureStore";

const playerId = asPlayerId("alex");
const stone = blockStateOf("minecraft:stone");
const origin = cellOf({ x: 0, y: 64, z: 0 });
const wideBox = cellBox(origin, cellOf({ x: 4, y: 65, z: 1 }));
// The input box must fit below the build ceiling before rotation.
const base = cell.map((c) =>
  cellOf({ ...c, y: Math.min(c.y, WORLD_Y.max - 5) }),
);
const sizeArb = fc.integer({ min: 1, max: 6 });
const boxArb = fc
  .tuple(base, sizeArb, sizeArb, sizeArb)
  .map(([min, x, y, z]) =>
    cellBox(
      cellOf(min),
      cellOf({ x: min.x + x - 1, y: min.y + y - 1, z: min.z + z - 1 }),
    ),
  );

function setup(box: CellBox = wideBox) {
  const world = new FakeWorld();
  const players = new FakeBuildPlayers();
  const structures = new FakeStructureStore(world);
  const repo = new FakeSessions(structures);
  const feedback = new FakeFeedback();
  const log = { warn: vi.fn() };
  const session = repo.getOrCreate(playerId);
  selectBetween(session, {
    dimensionId: overworld,
    from: box.min,
    to: box.max,
    material: stone,
  });
  session.openSelectionMenu();
  const rotate = new RotateBox(repo, world, players, structures, feedback, log);
  const jobs = new EditJobs(repo, world, feedback, log, players);
  const undo = new UndoEdit(
    repo,
    feedback,
    jobs,
    world,
    structures,
    log,
    players,
  );
  return {
    repo,
    world,
    players,
    structures,
    feedback,
    log,
    session,
    rotate,
    rotateSelection: new RotateSelection(repo, rotate, feedback, world),
    undo,
  };
}

it("rotates any selection with one union snapshot and never writes outside the union", async () => {
  await fc.assert(
    fc.property(boxArb, (box) => {
      const e = setup(box);
      const plan = planRotationAboutCenter(box);
      const writes = vi.spyOn(e.world, "setState");
      const mayEdit = vi.spyOn(e.world, "mayEdit");
      e.world.put(box.min, stone);
      expect(e.rotate.execute({ playerId, dimensionId: overworld })).toBe(
        "rotated",
      );
      expect(new Set(mayEdit.mock.calls)).toEqual(
        new Set([...cellsOf(plan.union)].map((cell) => [overworld, cell])),
      );
      expect(
        e.world.stateAt(
          overworld,
          cellOf({
            x: plan.target.max.x,
            y: plan.target.min.y,
            z: plan.target.min.z,
          }),
        ),
      ).toEqual(stone);
      for (const [, cell] of writes.mock.calls)
        expect(contains(plan.union, cell)).toBe(true);
      const [snapshot] = e.structures.live;
      const placed = e.structures.calls.find((call) => call.kind === "place");
      expect(placed).toMatchObject({
        kind: "place",
        dimensionId: overworld,
        anchor: plan.target.min,
        turn: 1,
      });
      if (placed?.kind !== "place")
        throw new Error("Missing rotated placement");
      const firstClear = e.structures.calls.findIndex(
        (c) => c.kind === "clearEntities" || c.kind === "clearBlocks",
      );
      const captures = e.structures.calls.slice(0, firstClear);
      expect(captures).toHaveLength(2);
      for (const area of [box, plan.union]) {
        expect(captures).toContainEqual({
          kind: "capture",
          dimensionId: overworld,
          box: area,
          ownerId: playerId,
          mode: "exact",
        });
      }
      expect(e.structures.calls).toContainEqual({
        kind: "clearEntities",
        dimensionId: overworld,
        box,
      });
      expect(e.structures.live.size).toBe(1);
      expect(e.structures.live.has(placed.handle)).toBe(false);
      expect(e.session.takeUndo()).toEqual({
        kind: "snapshot",
        snapshot: {
          dimensionId: overworld,
          box: plan.union,
          handle: snapshot,
          selection: {
            before: box,
            beforeTaps: { from: box.min, to: box.max },
            after: plan.target,
          },
        },
      });
      expect(e.session.takeUndo()).toBe("nothingToUndo");
      expect(selectionBoxOf(e.session.flow)).toEqual(plan.target);
      expect(e.session.flow).toMatchObject({
        kind: "selected",
        menuLevel: "root",
        selection: { dimensionId: overworld, material: stone },
      });
      expect(e.feedback.messages).toEqual([
        { message: "rotateDone", count: volume(box) },
      ]);
      expect(e.log.warn).not.toHaveBeenCalled();
    }),
  );
});

it("rotates the selected box once per press, restores the box and taps for each undone turn", () => {
  const e = setup();
  const cmd = { playerId, dimensionId: overworld };
  const { union, target } = planRotationAboutCenter(wideBox);
  e.world.put(wideBox.min, stone);
  const states = () =>
    [...cellsOf(union)].map((cell) => e.world.stateAt(overworld, cell));
  const original = states();
  for (const [i, box] of [target, wideBox].entries()) {
    expect(e.rotateSelection.execute(cmd)).toBe("rotated");
    expect(e.session.flow).toMatchObject({
      kind: "selected",
      ...tappedSelection(selectionOf(overworld, box, stone), box.min, box.max),
    });
    expect(e.structures.live.size).toBe(i + 1);
  }
  for (const box of [target, wideBox]) {
    e.undo.execute({ playerId });
    expect(e.session.flow).toMatchObject({
      kind: "selected",
      ...tappedSelection(selectionOf(overworld, box, stone), box.min, box.max),
    });
  }
  expect(states()).toEqual(original);
  expect(e.session.hasHistory).toBe(false);
});

it("undo restores the rotated blocks and keeps an unrelated gold selection", () => {
  const e = setup();
  const { union } = planRotationAboutCenter(wideBox);
  const states = () =>
    [...cellsOf(union)].map((cell) => e.world.stateAt(overworld, cell));
  e.world.put(wideBox.min, stone);
  const original = states();
  expect(e.rotateSelection.execute({ playerId, dimensionId: overworld })).toBe(
    "rotated",
  );
  expect(states()).not.toEqual(original);

  const box = cellBox(
    cellOf({ x: 20, y: 64, z: 20 }),
    cellOf({ x: 22, y: 65, z: 22 }),
  );
  const gold = blockStateOf("minecraft:gold_block");
  e.session.clearSelection();
  selectBetween(e.session, {
    dimensionId: overworld,
    from: box.min,
    to: box.max,
    material: gold,
  });
  const flow = e.session.flow;
  e.undo.execute({ playerId });

  expect(states()).toEqual(original);
  expect(e.session.flow).toEqual(flow);
});

it("keeps a refused selection and reports the rotation guard's reason", () => {
  const e = setup();
  const before = e.session.flow;
  e.world.protectedCells.add(cellKey(wideBox.min));
  expect(e.rotateSelection.execute({ playerId, dimensionId: overworld })).toBe(
    "refused",
  );
  expect(e.feedback.messages.at(-1)?.message).toBe("rotateBlocked");
  expect(e.session.flow).toBe(before);
  expect(e.session.hasHistory).toBe(false);
});

it("reports no selection outside selected flow or in a different dimension", () => {
  const e = setup();
  expect(e.rotateSelection.execute({ playerId, dimensionId: nether })).toBe(
    "noSelection",
  );
  e.session.clearSelection();
  expect(e.rotateSelection.execute({ playerId, dimensionId: overworld })).toBe(
    "noSelection",
  );
  expect(e.feedback.messages.map((m) => m.message)).toEqual([
    "noSelection",
    "noSelection",
  ]);
  expect(e.structures.calls).toEqual([]);
});

it("undo restores every original union cell, including overwritten neighbors", async () => {
  await fc.assert(
    fc.property(boxArb, (box) => {
      const e = setup(box);
      const { union } = planRotationAboutCenter(box);
      const original = [...cellsOf(union)].map((cell, index) => ({
        cell,
        state: blockStateOf("minecraft:stone", { fixture: index }),
      }));
      for (const { cell, state } of original) e.world.put(cell, state);
      expect(e.rotate.execute({ playerId, dimensionId: overworld })).toBe(
        "rotated",
      );
      e.undo.execute({ playerId });
      for (const { cell, state } of original)
        expect(e.world.stateAt(overworld, cell)).toEqual(state);
      expect(e.structures.live.size).toBe(0);
      expect(e.session.hasHistory).toBe(false);
    }),
  );
});

it("refuses protection on any union cell outside the source without capturing or writing", async () => {
  await fc.assert(
    fc.property(fc.nat(), (index) => {
      const e = setup();
      const outside = [
        ...cellsOf(planRotationAboutCenter(wideBox).union),
      ].filter((cell) => !contains(wideBox, cell));
      const blocked = outside[index % outside.length];
      if (!blocked) throw new Error("Missing outside cell");
      e.world.protectedCells.add(cellKey(blocked));
      const before = structuredClone(e.session);
      expect(e.rotate.execute({ playerId, dimensionId: overworld })).toBe(
        "refused",
      );
      expect(e.structures.calls).toEqual([]);
      expect(e.structures.live.size).toBe(0);
      expect(e.world.writes).toBe(0);
      expect(e.session).toEqual(before);
      expect(e.feedback.messages.at(-1)?.message).toBe("rotateBlocked");
    }),
  );
});

it("refuses a laid cell anywhere in the selection before capturing or writing", async () => {
  await fc.assert(
    fc.property(fc.nat(), (index) => {
      const e = setup();
      const cells = [...cellsOf(wideBox)];
      const cell = cells[index % cells.length];
      if (!cell) throw new Error("Missing source cell");
      e.world.laidCells.add(cellKey(cell));
      const before = structuredClone(e.session);
      expect(e.rotate.execute({ playerId, dimensionId: overworld })).toBe(
        "refused",
      );
      expect(e.feedback.messages.at(-1)?.message).toBe("rotateBlocked");
      expect(e.structures.calls).toEqual([]);
      expect(e.world.writes).toBe(0);
      expect(e.session).toEqual(before);
    }),
  );
});

it("preserves the selection on either capture refusal and discards the union snapshot before reporting", () => {
  for (const second of [false, true]) {
    const e = setup();
    const before = structuredClone(e.session);
    const flow = e.session.flow;
    e.structures.captureRefusals = second
      ? [undefined, "tooLarge"]
      : ["tooLarge"];
    const capture = vi.spyOn(e.structures, "capture");
    const discard = vi.spyOn(e.structures, "discard");
    const showMessage = vi.spyOn(e.feedback, "showMessage");
    expect(e.rotate.execute({ playerId, dimensionId: overworld })).toBe(
      "refused",
    );
    expect(e.structures.calls.some((c) => c.kind === "clearEntities")).toBe(
      false,
    );
    expect(e.structures.live.size).toBe(0);
    expect(e.world.writes).toBe(0);
    expect(e.session).toEqual(before);
    expect(e.session.flow).toBe(flow);
    expect(e.session.hasHistory).toBe(false);
    expect(capture).toHaveBeenCalledTimes(second ? 2 : 1);
    if (second) {
      expect(discard).toHaveBeenCalledExactlyOnceWith(
        capture.mock.results[0]?.value,
      );
      expect(discard.mock.invocationCallOrder[0]).toBeGreaterThan(
        capture.mock.invocationCallOrder[1] ?? Infinity,
      );
      expect(discard).toHaveBeenCalledBefore(showMessage);
    } else {
      expect(discard).not.toHaveBeenCalled();
    }
    expect(e.feedback.messages).toStrictEqual([
      {
        message: "rotateTooLarge",
        count: volume(planRotationAboutCenter(wideBox).union),
      },
    ]);
  }
});

it("checks union size before busy and busy before protection", () => {
  const thin = cellBox(origin, cellOf({ x: 63, y: 79, z: 0 }));
  expect(volume(thin)).toBeLessThan(BUILD_SPEC.maxCopyVolume);
  for (const box of [thin, wideBox]) {
    const e = setup(box);
    e.session.beginEdit();
    const before = structuredClone(e.session);
    const mayEdit = vi.spyOn(e.world, "mayEdit");
    const oversized = box === thin;
    expect(e.rotate.execute({ playerId, dimensionId: overworld })).toBe(
      oversized ? "refused" : "busy",
    );
    expect(e.feedback.messages.at(-1)).toEqual({
      message: oversized ? "rotateTooLarge" : "busy",
      count: oversized ? volume(planRotationAboutCenter(box).union) : undefined,
    });
    expect(mayEdit).not.toHaveBeenCalled();
    expect(e.structures.calls).toEqual([]);
    expect(e.structures.live.size).toBe(0);
    expect(e.world.writes).toBe(0);
    expect(e.session).toEqual(before);
  }
});

it("ignores idle, incomplete and other-dimension selections", () => {
  for (const kind of ["idle", "point1", "selected"] as const) {
    const e = setup();
    e.session.clearSelection();
    if (kind === "point1")
      startAt(e.session, {
        dimensionId: overworld,
        cell: origin,
        material: stone,
      });
    if (kind === "selected")
      selectBetween(e.session, {
        dimensionId: nether,
        from: wideBox.min,
        to: wideBox.max,
        material: stone,
      });
    const beforeFlow = e.session.flow;
    const before = structuredClone(e.session);
    expect(e.rotate.execute({ playerId, dimensionId: overworld })).toBe(
      "ignored",
    );
    expect(e.structures.calls).toEqual([]);
    expect(e.feedback.messages).toEqual([]);
    expect(e.session).toEqual(before);
    expect(e.session.flow).toBe(beforeFlow);
  }
});

it("ignores an absent session without creating one", () => {
  const e = setup();
  e.repo.remove(playerId);
  expect(e.rotate.execute({ playerId, dimensionId: overworld })).toBe(
    "ignored",
  );
  expect(e.repo.get(playerId)).toBeUndefined();
  expect(e.structures.calls).toEqual([]);
  expect(e.feedback.messages).toEqual([]);
});

it.each(["clear", "place", "place and rollback"] as const)(
  "attempts snapshot restoration after a failed %s and preserves earlier undo",
  (failure) => {
    const e = setup();
    const { union } = planRotationAboutCenter(wideBox);
    const previous = e.structures.capture(
      overworld,
      wideBox,
      playerId,
      "exact",
    );
    if (previous === "tooLarge" || previous === "unreadable")
      throw new Error("Missing snapshot");
    e.session.recordSnapshot({
      dimensionId: overworld,
      box: wideBox,
      handle: previous,
    });
    e.structures.calls.length = 0;
    const before = structuredClone(e.session);
    const flow = e.session.flow;
    const capture = vi.spyOn(e.structures, "capture");
    e.world.put(origin, stone);
    e.world.put(union.min, stone);
    if (failure === "clear") e.structures.clearBlocksSucceeds = false;
    else if (failure === "place and rollback")
      e.structures.placeSucceeds = false;
    else {
      const place = e.structures.place.bind(e.structures);
      vi.spyOn(e.structures, "place").mockImplementation((...args) => {
        e.structures.placeSucceeds = args[3] !== 1;
        return place(...args);
      });
    }
    expect(e.rotate.execute({ playerId, dimensionId: overworld })).toBe(
      "refused",
    );
    const restore = e.structures.calls
      .filter((call) => call.kind === "place")
      .at(-1);
    expect(restore).toMatchObject({
      kind: "place",
      handle:
        capture.mock.results[
          capture.mock.calls.findIndex(([, area]) => sameBox(area, union))
        ]?.value,
      dimensionId: overworld,
      anchor: union.min,
      turn: 0,
    });
    if (restore?.kind !== "place") throw new Error("Missing restoration");
    expect(e.session.flow).toBe(flow);
    expect(e.log.warn).toHaveBeenCalledOnce();
    if (failure === "place and rollback") {
      expect(e.feedback.messages).toEqual([{ message: "rotateIncomplete" }]);
      expect([...e.structures.live]).toEqual([previous, restore.handle]);
      expect(e.structures.calls).toContainEqual({
        kind: "discard",
        handle: capture.mock.results[1]?.value,
      });
      const entry = e.session.takeUndo();
      expect(entry).toStrictEqual({
        kind: "snapshot",
        snapshot: {
          dimensionId: overworld,
          box: union,
          handle: restore.handle,
        },
      });
      if (typeof entry === "string") throw new Error(entry);
      e.session.putBackUndo(entry);
      e.structures.placeSucceeds = true;
      e.world.put(union.min, blockStateOf("minecraft:dirt"));
      e.undo.execute({ playerId });
      expect(e.world.stateAt(overworld, origin)).toEqual(stone);
      expect(e.world.stateAt(overworld, union.min)).toEqual(stone);
      expect([...e.structures.live]).toEqual([previous]);
      expect(e.session.takeUndo()).toMatchObject({
        snapshot: { handle: previous },
      });
      return;
    }
    expect(e.world.stateAt(overworld, origin)).toEqual(stone);
    expect(
      e.structures.calls.slice(e.structures.calls.indexOf(restore) + 1),
    ).toContainEqual({
      kind: "discard",
      handle: restore.handle,
    });
    expect(e.structures.calls).toContainEqual({
      kind: "clearEntities",
      dimensionId: overworld,
      box: union,
    });
    expect([...e.structures.live]).toEqual([previous]);
    expect(e.session).toEqual(before);
    expect(e.feedback.messages).toEqual([{ message: "rotateFailed" }]);
  },
);

it("retains an earlier snapshot and frees a player buried in the rotated target", () => {
  const e = setup();
  const plan = planRotationAboutCenter(wideBox);
  const previous = e.structures.capture(overworld, wideBox, playerId, "exact");
  if (previous === "tooLarge" || previous === "unreadable")
    throw new Error(previous);
  e.session.recordSnapshot({
    dimensionId: overworld,
    box: wideBox,
    handle: previous,
  });
  for (const cell of cellsOf(wideBox)) e.world.put(cell, stone);
  e.players.occupants.set(playerId, {
    dimensionId: overworld,
    feet: plan.target.min,
  });
  expect(e.rotate.execute({ playerId, dimensionId: overworld })).toBe(
    "rotated",
  );
  expect(e.structures.live.has(previous)).toBe(true);
  expect(e.structures.live.size).toBe(2);
  expect(e.players.moves).toEqual([
    { playerId, cell: { ...plan.target.min, y: wideBox.max.y + 1 } },
  ]);
  expect(e.session.takeUndo()).toMatchObject({
    kind: "snapshot",
    snapshot: { box: plan.union },
  });
  expect(e.session.takeUndo()).toMatchObject({
    kind: "snapshot",
    snapshot: { handle: previous },
  });
  expect(e.session.takeUndo()).toBe("nothingToUndo");
});

it.each([false, true])(
  "Build Undo reverses a fresh line rotation only when it succeeds (blocked: %s)",
  (blocked) => {
    const end = cellOf({ ...origin, x: origin.x + 4 });
    const box = cellBox(origin, end);
    const e = setup(box);
    e.session.clearSelection();
    const point = startAt(e.session, {
      dimensionId: overworld,
      cell: origin,
      material: stone,
    });
    e.session.tapAir(end, OVERWORLD_RANGE);
    for (const cell of cellsOf(box)) e.world.put(cell, stone);
    const union = planRotationAboutCenter(box).union;
    const original = [...cellsOf(union)].map((cell) =>
      e.world.stateAt(overworld, cell),
    );
    if (blocked) e.world.protectedCells.add(cellKey(origin));
    expect(
      e.rotateSelection.execute({ playerId, dimensionId: overworld }),
    ).toBe(blocked ? "refused" : "rotated");
    const press = new PressUndo(
      new StepBackSelection(e.repo, e.feedback),
      e.undo,
    );
    expect(press.execute({ playerId })).toBe(blocked ? "stepped" : "undone");
    if (blocked) expect(e.session.flow).toEqual(point);
    else {
      expect(selectionBoxOf(e.session.flow)).toEqual(box);
      expect(e.session.flow).not.toHaveProperty("freshEnd");
      expect(e.feedback.messages.at(-1)?.message).toBe("undoDone");
      expect(
        [...cellsOf(union)].map((cell) => e.world.stateAt(overworld, cell)),
      ).toEqual(original);
    }
    expect(e.session.hasHistory).toBe(false);
  },
);
