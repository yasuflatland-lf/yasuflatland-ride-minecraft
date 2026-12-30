import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { ChooseTerrain } from "../../../src/application/build/chooseTerrain";
import { ConfirmShape } from "../../../src/application/build/confirmShape";
import { ConfirmTerrain } from "../../../src/application/build/confirmTerrain";
import { MenuChoices } from "../../../src/application/build/menuChoices";
import { SetPoint } from "../../../src/application/build/setPoint";
import { StopTerrain } from "../../../src/application/build/stopTerrain";
import { UndoEdit } from "../../../src/application/build/undoEdit";
import { AIR, blockStateOf } from "../../../src/domain/build/blockState";
import { boxFromSize, cellBox, cellsOf } from "../../../src/domain/build/box";
import { SCAN_STEP } from "../../../src/domain/build/edit/change";
import { selectionOf } from "../../../src/domain/build/selection";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { type Cell, cellOf } from "../../../src/domain/shared/cells";
import { NETHER_RANGE, OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { buildFixture } from "../../support/buildFixture";
import {
  aimLiveHeight,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { dirt, playerId, stone } from "../../support/buildValues";
import { cellKey, nether, overworld } from "./fakes";
import { menuCasesFor, menuUi } from "./fakes/menuChoices";
import { FakeStructureStore } from "./fakes/structureStore";

const top = OVERWORLD_RANGE.maxY;

function setup(dimensionId = overworld) {
  const { world, repo, feedback, players, jobs, session } = buildFixture();
  world.heightRanges.set(nether, NETHER_RANGE);
  const range = world.heightRange(dimensionId);
  const select = (from: Cell, to: Cell) => {
    session.clearSelection();
    selectBetween(session, { dimensionId, from, to, material: stone, range });
  };
  return {
    repo,
    players,
    jobs,
    feedback,
    world,
    session,
    select,
    choose: new ChooseTerrain(repo, feedback, world),
    confirm: new ConfirmTerrain(repo, feedback, jobs, world),
    fill: new ConfirmShape(repo, feedback, jobs),
    undo: new UndoEdit(
      repo,
      feedback,
      jobs,
      world,
      new FakeStructureStore(),
      {
        warn: () => {},
      },
      players,
    ),
    setPoint: new SetPoint(repo, world, feedback),
    drain: () => {
      for (let tick = 0; session.isEditing; tick++) jobs.step(tick);
    },
  };
}

const removeAbove = (e: ReturnType<typeof setup>) => {
  e.choose.execute({ playerId, op: "removeAbove" });
  e.confirm.execute({ playerId });
};

it("leaves the session available when terrain feedback throws", () => {
  const e = setup();
  e.select(cellOf({ x: 0, y: 60, z: 0 }), cellOf({ x: 1, y: 60, z: 1 }));
  e.choose.execute({ playerId, op: "removeAbove" });
  vi.spyOn(e.feedback, "showMessage").mockImplementation(() => {
    throw new Error("feedback unavailable");
  });
  expect(() => e.confirm.execute({ playerId })).toThrow("feedback unavailable");
  expect(e.session.isEditing).toBe(false);
});

it("keeps the floor and clears everything above it to the world top, whichever point is lower", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 4 }),
      fc.integer({ min: 1, max: 4 }),
      fc.integer({ min: 0, max: 5 }),
      fc.boolean(),
      (sx, sz, rise, reversed) => {
        const e = setup();
        const low = cellOf({ x: 0, y: 60, z: 0 });
        const high = cellOf({ x: sx - 1, y: 60 + rise, z: sz - 1 });
        const floor = cellOf({ x: 0, y: 60, z: 0 });
        const above = cellOf({ x: sx - 1, y: 61, z: sz - 1 });
        const ceiling = cellOf({ x: 0, y: top, z: 0 });
        const outside = cellOf({ x: sx, y: 61, z: 0 });
        const below = cellOf({ x: 0, y: 59, z: 0 });
        for (const cell of [floor, above, ceiling, outside, below])
          e.world.put(cell, stone);
        e.select(reversed ? high : low, reversed ? low : high);
        removeAbove(e);
        expect(e.feedback.messages.at(-1)?.message).toBe("removing");
        e.drain();
        expect(e.world.stateAt(overworld, floor)).toEqual(stone);
        expect(e.world.stateAt(overworld, above)).toEqual(AIR);
        expect(e.world.stateAt(overworld, ceiling)).toEqual(AIR);
        expect(e.world.stateAt(overworld, outside)).toEqual(stone);
        expect(e.world.stateAt(overworld, below)).toEqual(stone);
      },
    ),
  );
});

it("starts a 40 by 40 removal and counts only blocks changed, including a late column", () => {
  const e = setup();
  const from = cellOf({ x: -20, y: top - 2, z: -20 });
  const to = cellOf({ x: 19, y: top - 2, z: 19 });
  const first = cellOf({ ...from, y: top });
  const last = cellOf({ ...to, y: top - 1 });
  e.world.put(first, stone);
  e.world.put(last, dirt);
  e.world.unreadableCells.add(cellKey(cellOf({ ...to, y: top })));
  e.select(from, to);
  removeAbove(e);
  expect(e.session.isEditing).toBe(true);
  e.jobs.step(0);
  e.jobs.step(1);
  expect(e.feedback.notices).toEqual([{ notice: "terrainWaiting", chunks: 1 }]);
  expect(e.world.stateAt(overworld, first)).toEqual(AIR);
  expect(e.world.stateAt(overworld, last)).toEqual(dirt);
  expect(e.session.isEditing).toBe(true);
  e.jobs.step(BUILD_SPEC.terrainProgressTicks);
  expect(e.feedback.messages.at(-1)).toEqual({
    message: "terrainProgress",
    count: 1,
    pendingChunks: 1,
  });
  e.world.unreadableCells.clear();
  e.jobs.step(1 + BUILD_SPEC.terrainRetryTicks);
  expect(e.session.isEditing).toBe(false);
  expect(e.world.stateAt(overworld, last)).toEqual(AIR);
  expect(e.feedback.messages.at(-1)).toMatchObject({
    message: "editDoneCount",
    count: 2,
  });
});

it("stops a waiting removal before the chunk loads and sends no more progress", () => {
  const e = setup();
  const from = cellOf({ x: 0, y: top - 1, z: 0 });
  const to = cellOf({ x: 1, y: top - 1, z: 0 });
  const first = cellOf({ ...from, y: top });
  const pending = cellOf({ ...to, y: top });
  e.world.put(first, stone);
  e.world.put(pending, stone);
  e.world.unreadableCells.add(cellKey(pending));
  e.select(from, to);
  removeAbove(e);
  e.jobs.step(0);
  expect(e.feedback.notices).toEqual([{ notice: "terrainWaiting", chunks: 1 }]);
  expect(e.feedback.messages.at(-1)).toEqual({
    message: "terrainProgress",
    count: 1,
    pendingChunks: 1,
  });

  new StopTerrain(e.jobs, e.feedback).execute({ playerId, reason: "menu" });
  expect(e.session.runningEdit).toBeUndefined();
  expect(e.session.hasHistory).toBe(false);
  e.world.unreadableCells.clear();
  e.jobs.step(BUILD_SPEC.terrainRetryTicks);
  e.jobs.step(BUILD_SPEC.terrainIdleTicks);
  expect(e.world.stateAt(overworld, first)).toEqual(AIR);
  expect(e.world.stateAt(overworld, pending)).toEqual(stone);
  expect(e.feedback.messages).toEqual([
    { message: "removing" },
    { message: "terrainProgress", count: 1, pendingChunks: 1 },
    { message: "editDoneCount", count: 1 },
  ]);
  expect(e.feedback.notices).toEqual([{ notice: "terrainWaiting", chunks: 1 }]);
});

it("keeps the original box selected after Remove above", () => {
  const e = setup();
  const from = cellOf({ x: 0, y: 60, z: 0 });
  const to = cellOf({ x: 2, y: 64, z: 2 });
  e.select(from, to);
  removeAbove(e);
  expect(e.session.isEditing).toBe(true);
  e.drain();
  expect(e.session.flow).toMatchObject({
    kind: "selected",
    selection: { box: cellBox(from, to) },
  });
  expect(e.session.confirmedBox).toEqual({
    material: stone,
    dimensionId: overworld,
    box: cellBox(from, to),
  });
});

it("finishes with the count message, adds no history, and takes no Undo hint", () => {
  const e = setup();
  e.world.put(cellOf({ x: 0, y: 61, z: 0 }), stone);
  e.world.put(cellOf({ x: 0, y: 62, z: 0 }), stone);
  e.select(cellOf({ x: 0, y: 60, z: 0 }), cellOf({ x: 0, y: 60, z: 0 }));
  removeAbove(e);
  e.drain();
  expect(e.feedback.messages.at(-1)).toMatchObject({
    message: "editDoneCount",
    count: 2,
  });
  expect(e.session.hasHistory).toBe(false);
  expect(e.feedback.undoHints).toEqual([]);
});

it("excludes a refused erase from the Remove above count", () => {
  const e = setup();
  const floor = cellOf({ x: 0, y: top - 1, z: 0 });
  const above = cellOf({ ...floor, y: top });
  e.world.put(above, stone);
  e.world.refusedCells.add(cellKey(above));
  const erase = vi.spyOn(e.world, "erase");
  e.select(floor, floor);
  removeAbove(e);
  e.drain();
  expect(erase).toHaveBeenCalledWith(overworld, above);
  expect(e.world.stateAt(overworld, above)).toEqual(stone);
  expect(e.feedback.messages.at(-1)).toEqual({
    message: "editDoneCount",
    count: 0,
  });
});

it("leaves an earlier edit undoable and skips the cells Remove above changed", () => {
  const e = setup();
  const line = [
    ...cellsOf(
      cellBox(cellOf({ x: 0, y: 61, z: 0 }), cellOf({ x: 5, y: 61, z: 0 })),
    ),
  ];
  for (const cell of line) e.world.put(cell, dirt);
  e.select(line[0] as Cell, line[5] as Cell);
  e.fill.execute({ playerId, style: "fill" });
  e.drain();
  expect(e.session.hasHistory).toBe(true);
  e.select(cellOf({ x: 0, y: 60, z: 0 }), cellOf({ x: 2, y: 60, z: 0 }));
  removeAbove(e);
  e.drain();
  expect(e.session.hasHistory).toBe(true);
  e.undo.execute({ playerId });
  e.drain();
  expect(e.feedback.messages.at(-1)).toMatchObject({
    message: "undoDonePartial",
    count: 3,
    skippedCount: 3,
  });
  expect(line.map((cell) => e.world.stateAt(overworld, cell))).toEqual([
    AIR,
    AIR,
    AIR,
    dirt,
    dirt,
    dirt,
  ]);
  expect(e.session.hasHistory).toBe(false);
});

it("skips a new chest when undoing a shape after Remove above", () => {
  const e = setup();
  const target = cellOf({ x: 0, y: 61, z: 0 });
  const other = cellOf({ x: 1, y: 61, z: 0 });
  e.select(target, other);
  e.fill.execute({ playerId, style: "fill" });
  e.drain();
  const floor = cellOf({ ...target, y: 60 });
  e.select(floor, floor);
  removeAbove(e);
  e.drain();
  expect(e.world.stateAt(overworld, target)).toEqual(AIR);
  const chest = blockStateOf("minecraft:chest");
  e.world.put(target, chest);
  e.undo.execute({ playerId });
  e.drain();
  expect(e.world.stateAt(overworld, target)).toEqual(chest);
  expect(e.world.stateAt(overworld, other)).toEqual(AIR);
  expect(e.feedback.messages.at(-1)).toMatchObject({
    message: "undoDonePartial",
    count: 1,
    skippedCount: 1,
  });
});

function terrainWithProtections() {
  const e = setup();
  const chest = cellOf({ x: 0, y: 61, z: 0 });
  const laid = cellOf({ x: 1, y: 61, z: 0 });
  const claimed = cellOf({ x: 2, y: 61, z: 0 });
  const open = cellOf({ x: 3, y: 61, z: 0 });
  const chestState = blockStateOf("minecraft:chest");
  e.world.put(chest, chestState);
  e.world.put(laid, dirt);
  e.world.put(claimed, dirt);
  e.world.laidCells.add(cellKey(laid));
  e.world.protectedCells.add(cellKey(claimed));
  e.select(cellOf({ ...chest, y: 60 }), open);
  return { e, chest, chestState, laid, claimed, open };
}

it("Remove above clears and counts the chest but keeps claimed and laid cells", () => {
  const { e, chest, laid, claimed, open } = terrainWithProtections();
  e.world.put(open, stone);
  removeAbove(e);
  e.drain();
  expect(e.world.stateAt(overworld, chest)).toEqual(AIR);
  expect(e.world.stateAt(overworld, laid)).toEqual(dirt);
  expect(e.world.stateAt(overworld, claimed)).toEqual(dirt);
  expect(e.world.stateAt(overworld, open)).toEqual(AIR);
  expect(e.feedback.messages.at(-1)).toMatchObject({
    message: "editDoneCount",
    count: 2,
  });
});

it("Fill below keeps the chest and the claimed and laid cells", () => {
  const { e, chest, chestState, laid, claimed, open } =
    terrainWithProtections();
  fillBelow(e);
  e.drain();
  expect(e.world.stateAt(overworld, chest)).toEqual(chestState);
  expect(e.world.stateAt(overworld, laid)).toEqual(dirt);
  expect(e.world.stateAt(overworld, claimed)).toEqual(dirt);
  expect(e.world.stateAt(overworld, open)).toEqual(stone);
});

it("uses the same terrain span for the refusal count, confirmation form and edited cells", async () => {
  const side = fc.integer({ min: 1, max: 32 });
  const height = fc.integer({ min: 1, max: 8 });
  await fc.assert(
    fc.property(
      fc.constantFrom("fillBelow" as const, "removeAbove" as const),
      side,
      side,
      height,
      height,
      height,
      fc.integer({ min: -64, max: 300 }),
      (op, x, z, liveHeight, first, second, minY) => {
        const e = setup();
        const range = { minY, maxY: minY + 7 };
        e.world.heightRanges.set(overworld, range);
        const origin = cellOf({ x: -5, y: minY, z: 2 });
        const box = boxFromSize(origin, { x, y: liveHeight, z });
        const taps = {
          from: cellOf({ ...box.min, y: minY + first - 1 }),
          to: cellOf({ ...box.max, y: minY + second - 1 }),
        };
        const start =
          op === "fillBelow" ? minY : Math.min(taps.from.y, taps.to.y) + 1;
        const end =
          op === "fillBelow" ? Math.max(taps.from.y, taps.to.y) : range.maxY;
        const layers = end - start + 1;

        // Widen the same footprint past the limit without changing either tap height.
        const width =
          Math.floor(BUILD_SPEC.maxFillMarks / (z * Math.max(1, layers))) + 1;
        const wide = boxFromSize(origin, { x: width, y: liveHeight, z });
        e.session.confirmBox(selectionOf(overworld, wide, stone), {
          from: taps.from,
          to: cellOf({ ...wide.max, y: taps.to.y }),
        });
        e.choose.execute({ playerId, op });
        if (op === "fillBelow") {
          expect(e.feedback.messages.at(-1)).toMatchObject({
            message: "tooLarge",
            count: width * z * layers,
          });
        } else {
          expect(e.session.flow).toMatchObject({ kind: "terrainConfirm", op });
        }

        e.session.confirmBox(selectionOf(overworld, box, stone), taps);
        e.choose.execute({ playerId, op });
        expect(e.session.flow).toMatchObject({ kind: "terrainConfirm", op });
        expect(e.world.writes).toBe(0);
        expect(e.session.isEditing).toBe(false);
        const choices = new MenuChoices(
          e.repo,
          { ...menuCasesFor(e.repo, e.world), confirmTerrain: e.confirm },
          { blocks: e.world, feedback: e.feedback, ...menuUi() },
        );
        const form = choices.openTerrainConfirm(playerId);
        if (layers === 0) {
          expect(form).toBeUndefined();
          expect(e.feedback.messages.at(-1)).toMatchObject({
            message: "editDoneCount",
            count: 0,
          });
          expect(e.world.writes).toBe(0);
          return;
        }
        expect(form).toMatchObject({
          op,
          sides: { x, z },
          minY: start,
          maxY: end,
        });
        const expected = boxFromSize(cellOf({ ...origin, y: start }), {
          x,
          y: layers,
          z,
        });
        const remaining = new Set<string>();
        for (const cell of cellsOf(expected)) {
          remaining.add(cellKey(cell));
        }
        if (op === "removeAbove") {
          // Extra cells must also be solid or clearing them would skip the write.
          vi.spyOn(e.world, "stateAt").mockReturnValue(stone);
        }
        const setState = vi.spyOn(e.world, "setState");
        const erase = vi.spyOn(e.world, "erase");
        choices.chooseTerrain(playerId, "confirm");
        expect(e.session.runningEdit).toBe("terrain");
        expect(e.feedback.messages.at(-1)?.message).toBe(
          op === "fillBelow" ? "building" : "removing",
        );
        e.drain();
        const writes = op === "removeAbove" ? erase : setState;
        expect(op === "removeAbove" ? setState : erase).not.toHaveBeenCalled();
        for (const [, cell] of writes.mock.calls)
          remaining.delete(cellKey(cell));
        expect(remaining.size).toBe(0);
        expect(e.world.writes).toBe(x * z * layers);
      },
    ),
  );
});

it("starts a 40 x 40 Fill below and continues through a newly readable cell", () => {
  const e = setup();
  const start = cellOf({ x: 0, y: -62, z: 0 });
  const middle = cellOf({ ...start, y: -63 });
  e.select(start, cellOf({ ...start, x: 39, z: 39 }));
  e.world.put(middle, blockStateOf("minecraft:water"));
  e.world.unreadableCells.add(cellKey(middle));
  fillBelow(e);
  expect(e.session.isEditing).toBe(true);
  for (let tick = 0; tick < 3; tick++) e.jobs.step(tick);
  expect(e.world.writes).toBe(40 * 40 * 3 - 1);
  expect(e.feedback.notices).toEqual([{ notice: "terrainWaiting", chunks: 1 }]);
  e.world.unreadableCells.clear();
  e.jobs.step(2 + BUILD_SPEC.terrainRetryTicks);
  expect(e.session.isEditing).toBe(false);
  expect(e.world.stateAt(overworld, middle)).toEqual(stone);
  expect(e.feedback.messages.at(-1)).toMatchObject({
    message: "editDoneCount",
    count: 40 * 40 * 3,
  });
});

it("reports pending chunks and stops a waiting Fill below before retry", () => {
  const e = setup();
  const first = cellOf({ x: 15, y: OVERWORLD_RANGE.minY, z: 0 });
  const last = cellOf({ ...first, x: 32 });
  e.select(first, last);
  for (const x of [31, 32])
    e.world.unreadableCells.add(cellKey(cellOf({ ...first, x })));
  fillBelow(e);
  e.jobs.step(0);
  expect(e.feedback.notices).toEqual([{ notice: "terrainWaiting", chunks: 2 }]);
  expect(e.feedback.messages.at(-1)).toEqual({
    message: "terrainProgress",
    count: 1,
    pendingChunks: 2,
  });

  new StopTerrain(e.jobs, e.feedback).execute({ playerId, reason: "menu" });
  expect(e.session.runningEdit).toBeUndefined();
  expect(e.session.hasHistory).toBe(false);
  e.world.unreadableCells.clear();
  e.jobs.step(BUILD_SPEC.terrainRetryTicks);
  expect(e.world.writes).toBe(1);
  expect(e.world.stateAt(overworld, first)).toEqual(stone);
  expect(e.feedback.messages.at(-1)).toEqual({
    message: "editDoneCount",
    count: 1,
  });
});

it.each([
  [60, "edit", "busy"],
  [top, "edit", "busy"],
  [60, "terrain", "busyTerrain"],
  [top, "terrain", "busyTerrain"],
] as const)(
  "refuses while another edit runs with a floor at y=%s and returns to aiming",
  (y, run, message) => {
    const e = setup();
    const from = cellOf({ x: 0, y, z: 0 });
    e.select(from, cellOf({ x: 1, y, z: 1 }));
    e.choose.execute({ playerId, op: "removeAbove" });
    expect(e.session.beginEdit(run)).toBeUndefined();
    e.confirm.execute({ playerId });
    expect(e.feedback.messages.at(-1)?.message).toBe(message);
    expect(e.session.flow).toMatchObject({
      kind: "point1",
      start: { cell: from },
    });
    expect(e.session.confirmedBox).toBeUndefined();
    expect(e.session.isEditing).toBe(true);
  },
);

it("starts no edit when the floor is the world top", () => {
  const e = setup();
  const from = cellOf({ x: 0, y: top, z: 0 });
  const to = cellOf({ x: 2, y: top, z: 2 });
  e.select(from, to);
  removeAbove(e);
  expect(e.session.isEditing).toBe(false);
  expect(e.session.flow).toMatchObject({
    kind: "selected",
    selection: { box: cellBox(from, to) },
  });
  expect(e.session.confirmedBox?.box).toEqual(cellBox(from, to));
  expect(e.feedback.messages.at(-1)).toMatchObject({
    message: "editDoneCount",
    count: 0,
  });
});

it("reports no selection and changes nothing outside its own flow state", () => {
  for (const kind of ["idle", "point1"] as const) {
    const e = setup();
    if (kind === "point1")
      startAt(e.session, {
        dimensionId: overworld,
        cell: cellOf({ x: 0, y: 0, z: 0 }),
        material: stone,
      });
    const before = e.session.flow;
    e.choose.execute({ playerId, op: "removeAbove" });
    e.confirm.execute({ playerId });
    expect(e.session.flow).toBe(before);
    expect(e.session.isEditing).toBe(false);
    expect(e.feedback.messages.map((m) => m.message)).toEqual([
      "noSelection",
      "noSelection",
    ]);
  }
});

it("ignores a block tap during the confirmation", () => {
  const e = setup();
  e.select(cellOf({ x: 0, y: 60, z: 0 }), cellOf({ x: 1, y: 60, z: 1 }));
  e.choose.execute({ playerId, op: "removeAbove" });
  const flow = e.session.flow;
  e.world.put(cellOf({ x: 5, y: 60, z: 5 }), stone);
  e.setPoint.execute({
    playerId,
    dimensionId: overworld,
    cell: cellOf({ x: 5, y: 60, z: 5 }),
  });
  expect(e.session.flow).toBe(flow);
  expect(e.feedback.messages).toEqual([]);
});

const fillBelow = (e: ReturnType<typeof setup>) => {
  e.choose.execute({ playerId, op: "fillBelow" });
  e.confirm.execute({ playerId });
};

it.each([
  { material: AIR, barrier: "protected" },
  { material: blockStateOf("minecraft:lava"), barrier: "solid" },
])(
  "fills $material.typeId up to a $barrier barrier",
  ({ material, barrier }) => {
    const e = setup();
    const start = cellOf({ x: 0, y: -61, z: 0 });
    const wall = cellOf({ x: 0, y: -62, z: 0 });
    e.select(start, start);
    e.world.put(start, material);
    if (barrier === "protected") e.world.protectedCells.add(cellKey(wall));
    if (barrier === "solid") e.world.put(wall, dirt);
    fillBelow(e);
    e.drain();
    expect(e.world.stateAt(overworld, start)).toEqual(stone);
    expect(
      e.world.stateAt(overworld, cellOf({ ...wall, y: wall.y - 1 })),
    ).toEqual(AIR);
    expect(e.world.writes).toBe(1);
    expect(e.feedback.messages.at(-1)).toMatchObject({
      message: "editDoneCount",
      count: 1,
    });
    expect(e.session.hasHistory).toBe(false);
    expect(e.feedback.undoHints).toEqual([]);
    expect(e.session.confirmedBox?.box).toEqual(cellBox(start, start));
  },
);

it("stops terrain edits at both Nether height limits", () => {
  const e = setup(nether);
  const floor = cellOf({ x: 0, y: NETHER_RANGE.minY, z: 0 });
  const ceiling = cellOf({ ...floor, y: NETHER_RANGE.maxY });
  const above = cellOf({ ...ceiling, y: ceiling.y + 1 });
  e.world.put(ceiling, stone);
  e.world.put(above, stone);
  e.select(floor, floor);
  removeAbove(e);
  e.drain();
  expect(e.world.stateAt(nether, ceiling)).toEqual(AIR);
  expect(e.world.stateAt(nether, above)).toEqual(stone);
  fillBelow(e);
  e.drain();
  expect(e.world.stateAt(nether, floor)).toEqual(stone);
  expect(e.world.stateAt(nether, cellOf({ ...floor, y: floor.y - 1 }))).toEqual(
    AIR,
  );
});

it("refuses an unstable material at menu choice without changing flow", () => {
  const e = setup();
  selectBetween(e.session, {
    dimensionId: overworld,
    from: cellOf({ x: 0, y: 0, z: 0 }),
    to: cellOf({ x: 1, y: 0, z: 1 }),
    material: blockStateOf("minecraft:sand"),
  });
  const flow = e.session.flow;
  e.choose.execute({ playerId, op: "fillBelow" });
  expect(e.session.flow).toBe(flow);
  expect(e.feedback.messages.at(-1)?.message).toBe("fillMaterialRefused");
  expect(e.world.writes).toBe(0);
});

it("keeps earlier history and moves its buried owner above the inclusive top layer", () => {
  const e = setup();
  const old = cellOf({ x: 10, y: 0, z: 10 });
  e.select(old, old);
  e.fill.execute({ playerId, style: "fill" });
  e.drain();
  const feet = cellOf({ x: 0, y: -63, z: 0 });
  e.players.occupants.set(playerId, { dimensionId: overworld, feet });
  const box = cellBox(
    cellOf({ x: 0, y: -64, z: 0 }),
    cellOf({ x: 0, y: -61, z: 0 }),
  );
  e.select(box.min, box.max);
  fillBelow(e);
  e.drain();
  expect(e.session.confirmedBox?.box).toEqual(box);
  expect(e.session.flow).toMatchObject({
    kind: "selected",
    selection: { box },
  });
  expect(e.feedback.messages.at(-1)).toMatchObject({
    message: "editDoneCount",
    count: 4,
  });
  expect(e.players.moves).toEqual([{ playerId, cell: { x: 0, y: -60, z: 0 } }]);
  expect(e.feedback.undoHints).toHaveLength(0);
  e.undo.execute({ playerId });
  e.drain();
  expect(e.world.stateAt(overworld, old)).toEqual(AIR);
  expect(e.world.stateAt(overworld, feet)).toEqual(stone);
  expect(e.session.hasHistory).toBe(false);
});

it("charges scan steps even when no writes are planned", () => {
  const e = setup();
  let reads = 0;
  function* scans(): Iterable<typeof SCAN_STEP> {
    for (let i = 0; i < BUILD_SPEC.blocksPerTick + 1; i++) {
      reads++;
      yield SCAN_STEP;
    }
  }
  e.session.beginEdit();
  e.jobs.start(playerId, overworld, scans(), "irreversible");
  e.jobs.step(0);
  expect(reads).toBe(BUILD_SPEC.blocksPerTick);
  expect(e.world.writes).toBe(0);
  expect(e.session.isEditing).toBe(true);
  e.jobs.step(1);
  expect(reads).toBe(BUILD_SPEC.blocksPerTick + 1);
  expect(e.session.isEditing).toBe(false);
});

it("budgets scans and writes together on a full-height fill", () => {
  const e = setup();
  e.select(cellOf({ x: 0, y: top, z: 0 }), cellOf({ x: 31, y: top, z: 31 }));
  fillBelow(e);
  e.jobs.step(0);
  expect(e.world.writes).toBe(BUILD_SPEC.blocksPerTick / 2);
  expect(e.session.isEditing).toBe(true);
  expect(e.feedback.messages.at(-1)).toEqual({
    message: "terrainProgress",
    count: e.world.writes,
    pendingChunks: 0,
  });
  e.drain();
  expect(e.world.writes).toBe(32 * 32 * (top - OVERWORLD_RANGE.minY + 1));
});

it.each([
  [overworld, OVERWORLD_RANGE],
  [nether, NETHER_RANGE],
] as const)(
  "reports the entire Fill below prism across unequal endpoints in %s",
  (dimensionId, { minY, maxY }) => {
    for (const lowerY of [minY, Math.floor((minY + maxY) / 2), maxY]) {
      for (const reversed of [false, true]) {
        const e = setup(dimensionId);
        const low = cellOf({ x: 0, y: lowerY, z: 0 });
        const high = cellOf({ x: 1024, y: maxY, z: 1023 });
        e.select(reversed ? high : low, reversed ? low : high);
        const flow = e.session.flow;
        e.choose.execute({ playerId, op: "fillBelow" });
        expect(e.session.flow).toBe(flow);
        expect(e.feedback.messages.at(-1)).toMatchObject({
          message: "tooLarge",
          count: 1025 * 1024 * (maxY - minY + 1),
        });
      }
    }
  },
);

it("keeps the confirmed box for Copy while Fill below uses the original corners", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 2, max: 8 }), (height) => {
      const e = setup();
      const from = cellOf({ x: 0, y: 60, z: 0 });
      const to = cellOf({ x: 2, y: 60, z: 2 });
      const above = cellOf({ ...from, y: from.y + 1 });
      aimLiveHeight(e.session, {
        dimensionId: overworld,
        from,
        to,
        material: stone,
        height,
      });
      e.session.confirmLiveHeight();
      e.choose.execute({ playerId, op: "fillBelow" });
      e.confirm.execute({ playerId });
      e.drain();
      expect(e.world.stateAt(overworld, above)).toEqual(AIR);
      expect(e.session.confirmedBox?.box).toEqual(
        cellBox(from, { ...to, y: from.y + height - 1 }),
      );
    }),
  );
});
