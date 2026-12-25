import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { EditJobs } from "../../../src/application/build/editJobs";
import { UndoEdit } from "../../../src/application/build/undoEdit";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import {
  cellKey,
  FakeBuildPlayers,
  FakeFeedback,
  FakeSessions,
  FakeWorld,
  overworld,
} from "./fakes";
import { FakeStructureStore } from "./fakes/structureStore";

const playerId = asPlayerId("alex");
const start = cellOf({ x: 0, y: 64, z: 0 });
const before = blockStateOf("minecraft:dirt");
const after = blockStateOf("minecraft:stone");

function setup() {
  const repo = new FakeSessions();
  const world = new FakeWorld();
  const feedback = new FakeFeedback();
  const jobs = new EditJobs(
    repo,
    world,
    feedback,
    { warn: () => {} },
    new FakeBuildPlayers(),
  );
  const session = repo.getOrCreate(playerId);
  return {
    repo,
    world,
    feedback,
    jobs,
    session,
    undo: new UndoEdit(
      repo,
      feedback,
      jobs,
      world,
      new FakeStructureStore(),
      {
        warn: () => {},
      },
      new FakeBuildPlayers(),
    ),
  };
}

function fill(cells = [start]) {
  const e = setup();
  for (const c of cells) e.world.put(c, before);
  e.session.beginEdit();
  const plan = cells.map((cell) => ({ cell, after }));
  e.jobs.start(playerId, overworld, plan, "undoable");
  e.jobs.step();
  return e;
}

describe("Undo conflicts", () => {
  it("preserves later edits and counts conflicts and unavailable restores", async () => {
    await fc.assert(
      fc.property(
        fc.array(
          fc.record({
            type: fc.constantFrom(
              "minecraft:stone",
              "minecraft:dirt",
              "minecraft:oak_stairs",
            ),
            state: fc.integer({ min: 0, max: 10 }),
            later: fc.constantFrom(
              "untouched",
              "reverted",
              "conflict",
              "sameAfter",
            ),
            guard: fc.constantFrom("none", "protected", "unreadable", "failed"),
          }),
          { minLength: 1, maxLength: 40 },
        ),
        (cells) => {
          const e = setup();
          const changes = cells.map((c, x) => ({
            cell: cellOf({ x, y: 64, z: 0 }),
            before: blockStateOf(c.type, { direction: c.state }),
            after: blockStateOf(c.type, { direction: c.state + 1 }),
          }));
          for (const c of changes) e.world.put(c.cell, c.before);
          e.session.beginEdit();
          e.jobs.start(playerId, overworld, changes, "undoable");
          e.jobs.step();
          let restored = 0;
          let skipped = 0;
          const expected = changes.map((change, i) => {
            const c = cells[i];
            if (!c) throw new Error("Missing generated cell");
            const current =
              c.later === "reverted"
                ? change.before
                : c.later === "conflict"
                  ? blockStateOf(c.type, { direction: c.state + 2 })
                  : change.after;
            e.world.put(change.cell, current);
            const key = cellKey(change.cell);
            if (c.guard === "protected") e.world.protectedCells.add(key);
            if (c.guard === "unreadable") e.world.unreadableCells.add(key);
            if (c.guard === "failed") e.world.refusedCells.add(key);
            if (c.guard === "unreadable") {
              skipped++;
              return current;
            }
            if (c.later === "reverted") return current;
            if (c.later === "conflict" || c.guard !== "none") {
              skipped++;
              return current;
            }
            restored++;
            return change.before;
          });
          const writes = e.world.writes;
          e.undo.execute({ playerId });
          e.jobs.step();
          const retry = restored === 0 && e.world.unreadableCells.size > 0;
          e.world.unreadableCells.clear();
          changes.forEach((c, i) => {
            expect(e.world.stateAt(overworld, c.cell)).toEqual(expected[i]);
          });
          expect(e.world.writes - writes).toBe(restored);
          expect(e.session.hasHistory).toBe(retry);
          if (retry) {
            expect(e.feedback.messages.at(-1)?.message).toBe("undoFailed");
            return;
          }
          expect(e.feedback.messages.at(-1)).toEqual(
            skipped > 0
              ? {
                  message: "undoDonePartial",
                  count: restored,
                  skippedCount: skipped,
                }
              : { message: "undoDone", count: restored },
          );
        },
      ),
    );
  });

  const row = [0, 1, 2].map((x) => cellOf({ x, y: 64, z: 0 }));

  it("retries an unloaded build once its cells are readable again", () => {
    const e = fill(row);
    for (const c of row) e.world.unreadableCells.add(cellKey(c));
    e.undo.execute({ playerId });
    e.jobs.step();
    expect(e.feedback.messages.at(-1)?.message).toBe("undoFailed");
    expect(e.session.hasHistory).toBe(true);

    e.world.unreadableCells.clear();
    for (const c of row) expect(e.world.stateAt(overworld, c)).toEqual(after);
    e.undo.execute({ playerId });
    e.jobs.step();
    for (const c of row) expect(e.world.stateAt(overworld, c)).toEqual(before);
    expect(e.session.hasHistory).toBe(false);
    expect(e.feedback.messages.at(-1)).toEqual({
      message: "undoDone",
      count: 3,
    });
  });

  it("consumes a record after restoring one of three cells", () => {
    const e = fill(row);
    for (const c of row.slice(1)) e.world.unreadableCells.add(cellKey(c));
    e.undo.execute({ playerId });
    e.jobs.step();
    expect(e.world.stateAt(overworld, start)).toEqual(before);
    expect(e.session.hasHistory).toBe(false);
    expect(e.feedback.messages.at(-1)).toEqual({
      message: "undoDonePartial",
      count: 1,
      skippedCount: 2,
    });
  });

  it("silently leaves an already reverted cell even when protected", () => {
    const e = fill();
    e.world.put(start, before);
    e.world.protectedCells.add(cellKey(start));
    const writes = e.world.writes;
    e.undo.execute({ playerId });
    e.jobs.step();
    expect(e.world.writes).toBe(writes);
    expect(e.feedback.messages.at(-1)).toEqual({
      message: "undoDone",
      count: 0,
    });
  });

  it.each(["protected", "failed", "kept", "conflict"])(
    "counts a %s cell and consumes its history",
    (reason) => {
      const e = fill();
      if (reason === "protected") e.world.protectedCells.add(cellKey(start));
      if (reason === "failed") e.world.refusedCells.add(cellKey(start));
      if (reason === "kept")
        e.world.put(start, blockStateOf("minecraft:chest"));
      if (reason === "conflict")
        e.world.put(start, blockStateOf("minecraft:gold_block"));
      const writes = e.world.writes;
      e.undo.execute({ playerId });
      e.jobs.step();
      expect(e.world.writes).toBe(writes);
      expect(e.feedback.messages.at(-1)).toEqual({
        message: "undoDonePartial",
        count: 0,
        skippedCount: 1,
      });
      expect(e.session.hasHistory).toBe(false);
    },
  );

  it("keeps the original completion message when every cell is restored", () => {
    const e = fill();
    e.undo.execute({ playerId });
    e.jobs.step();
    expect(e.world.stateAt(overworld, start)).toEqual(before);
    expect(e.feedback.messages.at(-1)).toEqual({
      message: "undoDone",
      count: 1,
    });
  });
});
