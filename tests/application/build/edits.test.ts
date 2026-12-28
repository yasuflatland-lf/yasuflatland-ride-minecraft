import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ConfirmShape } from "../../../src/application/build/confirmShape";
import { CopyBox } from "../../../src/application/build/copyBox";
import { CopySelection } from "../../../src/application/build/copySelection";
import { PasteAt } from "../../../src/application/build/pasteAt";
import { UndoEdit } from "../../../src/application/build/undoEdit";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { pasteTarget } from "../../../src/domain/build/clipboard/clipboard";
import { turnBetween } from "../../../src/domain/build/rotation/facing";
import { selectionOf } from "../../../src/domain/build/selection";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import type { PlayerId } from "../../../src/domain/shared/ids";
import { structureClipboard } from "../../support/buildClipboard";
import { buildFixture } from "../../support/buildFixture";
import {
  enterHeightStep,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import {
  dirt,
  otherPlayerId,
  playerId,
  stone,
} from "../../support/buildValues";
import { cellKey, FakeBuildPlayers, type FakeWorld, overworld } from "./fakes";
import { FakeStructureStore } from "./fakes/structureStore";

const sign = blockStateOf("minecraft:standing_sign");

function setup() {
  const { world, structures, repo, feedback, jobs } = buildFixture();
  return {
    repo,
    structures,
    feedback,
    world,
    jobs,
    fill: new ConfirmShape(repo, feedback, jobs),
    copy: new CopySelection(
      repo,
      new CopyBox(repo, new FakeStructureStore(), feedback),
      feedback,
      { facingOf: () => "east" },
    ),
    paste: new PasteAt(
      repo,
      world,
      feedback,
      new FakeStructureStore(),
      new FakeBuildPlayers(),
      { hide: () => {} },
    ),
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

type Env = ReturnType<typeof setup>;

function select(env: Env, player: PlayerId, size: number, y = 64) {
  const s = env.repo.getOrCreate(player);
  s.clearSelection();
  selectBetween(s, {
    from: cellOf({ x: 0, y, z: 0 }),
    to: cellOf({ x: size - 1, y, z: size - 1 }),
    dimensionId: overworld,
    material: stone,
  });
}

function confirmForCopy(env: Env) {
  const s = env.repo.getOrCreate(playerId);
  const flow = s.flow;
  if (flow.kind === "selected") s.confirmBox(flow.selection);
}

function runAll(env: Env, maxSteps = 1000) {
  for (
    let i = 0;
    i < maxSteps && env.repo.ids().some((id) => env.repo.get(id)?.isEditing);
    i++
  ) {
    env.jobs.step(0);
  }
}

function fillAndClearBeforeCompletion(env: Env, playerId: PlayerId) {
  env.fill.execute({ playerId, style: "fill" });
  env.repo.getOrCreate(playerId).clearSelection();
  runAll(env);
}

function snapshot(world: FakeWorld, size: number, y = 64) {
  const out: string[] = [];
  for (let x = 0; x < size; x++)
    for (let z = 0; z < size; z++)
      out.push(JSON.stringify(world.stateAt(overworld, cellOf({ x, y, z }))));
  return out;
}

describe("EditJobs properties", () => {
  it("shows the undo hint on the first nonempty edit per player session", async () => {
    const step = fc.record({
      playerId: fc.constantFrom(playerId, otherPlayerId),
      action: fc.constantFrom("edit", "empty", "undo", "remove"),
    });
    await fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 40 }), (steps) => {
        const env = setup();
        const hinted = new Set<PlayerId>();
        const expectedHints: PlayerId[] = [];
        for (const [i, { playerId, action }] of steps.entries()) {
          const y = 64 + i;
          const cell = cellOf({ x: 0, y, z: 0 });
          if (action === "remove") {
            env.repo.remove(playerId);
            hinted.delete(playerId);
          } else if (action === "undo") {
            // An undoable record can predate the first hint in this session.
            env.world.put(cell, stone);
            env.repo.getOrCreate(playerId).finishEdit(
              {
                dimensionId: overworld,
                changes: [{ cell, before: dirt, after: stone }],
              },
              "undoable",
            );
            env.undo.execute({ playerId });
            runAll(env);
            expect(env.feedback.messages.at(-1)).toEqual({
              message: "undoDone",
              count: 1,
            });
          } else {
            if (action === "empty") env.world.put(cell, stone);
            select(env, playerId, 1, y);
            fillAndClearBeforeCompletion(env, playerId);
            if (action === "edit" && !hinted.has(playerId)) {
              hinted.add(playerId);
              expectedHints.push(playerId);
            }
            expect(env.feedback.messages.at(-1)).toEqual({
              message: hinted.has(playerId) ? "editDone" : "editDoneCount",
              count: action === "edit" ? 1 : 0,
            });
          }
          expect(env.feedback.undoHints).toEqual(expectedHints);
        }
      }),
    );
  });

  it("promises the gesture only when the flow at completion offers Undo", () => {
    const cell = cellOf({ x: 0, y: 64, z: 0 });
    for (const name of [
      "point1",
      "endpoint",
      "heightStep",
      "idle",
      "pasteAim",
    ] as const) {
      const promises = name === "idle";
      const env = setup();
      select(env, playerId, 2);
      env.fill.execute({ playerId, style: "fill" });
      const session = env.repo.getOrCreate(playerId);
      session.clearSelection();
      if (name === "point1")
        startAt(session, { dimensionId: overworld, cell, material: stone });
      if (name === "endpoint" || name === "heightStep")
        select(env, playerId, 2);
      if (name === "heightStep") enterHeightStep(session, "cylinder");
      if (name === "pasteAim") {
        const box = cellBox(cell, cell);
        session.completeCopy(
          selectionOf(overworld, box, stone),
          structureClipboard(box, () => stone),
        );
      }
      expect(session.flow.kind).toBe(name === "endpoint" ? "selected" : name);
      runAll(env);
      expect(env.feedback.messages.at(-1), name).toEqual({
        message: promises ? "editDone" : "editDoneCount",
        count: 4,
      });
      expect(env.feedback.undoHints, name).toEqual(promises ? [playerId] : []);
      if (!promises) {
        env.repo.getOrCreate(playerId).clearSelection();
        select(env, playerId, 2, 70);
        fillAndClearBeforeCompletion(env, playerId);
        expect(env.feedback.undoHints, name).toEqual([playerId]);
      }
    }
  });

  it("fill then undo restores every cell", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.array(fc.tuple(fc.nat(11), fc.nat(11)), { maxLength: 20 }),
        (size, dirtCells) => {
          const env = setup();
          for (const [x, z] of dirtCells)
            env.world.put(cellOf({ x, y: 64, z }), dirt);
          const before = snapshot(env.world, 12);
          select(env, playerId, size);
          env.fill.execute({ playerId, style: "fill" });
          runAll(env);
          env.undo.execute({ playerId });
          runAll(env);
          expect(snapshot(env.world, 12)).toEqual(before);
        },
      ),
    );
  });

  it("never writes a kept or protected cell", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.nat(24), { maxLength: 10 }),
        fc.array(fc.nat(24), { maxLength: 10 }),
        (keptIdx, protectedIdx) => {
          const env = setup();
          const at = (i: number) => ({ x: i % 5, y: 64, z: Math.floor(i / 5) });
          for (const i of keptIdx) env.world.put(cellOf(at(i)), sign);
          for (const i of protectedIdx)
            env.world.protectedCells.add(cellKey(cellOf(at(i))));
          select(env, playerId, 5);
          env.fill.execute({ playerId, style: "fill" });
          runAll(env);
          for (const i of keptIdx) {
            expect(env.world.stateAt(overworld, cellOf(at(i)))).toEqual(sign);
          }
          for (const i of protectedIdx) {
            const s = env.world.stateAt(overworld, cellOf(at(i)));
            expect(s).not.toEqual(stone);
          }
        },
      ),
    );
  });

  it("never writes or records a cell the world cannot read", async () => {
    await fc.assert(
      fc.property(fc.array(fc.nat(24), { maxLength: 10 }), (unreadableIdx) => {
        const env = setup();
        const at = (i: number) => ({ x: i % 5, y: 64, z: Math.floor(i / 5) });
        for (const i of unreadableIdx)
          env.world.unreadableCells.add(cellKey(cellOf(at(i))));
        select(env, playerId, 5);
        env.fill.execute({ playerId, style: "fill" });
        runAll(env);
        const unreadable = new Set(unreadableIdx);
        expect(env.world.writes).toBe(25 - unreadable.size);
        expect(env.feedback.messages.at(-1)).toEqual({
          message: "editDoneCount",
          count: 25 - unreadable.size,
        });
      }),
    );
  });

  it("applies at most blocksPerTick changes per step", () => {
    const env = setup();
    const s = env.repo.getOrCreate(playerId);
    selectBetween(s, {
      from: cellOf({ x: 0, y: 0, z: 0 }),
      to: cellOf({ x: 63, y: 3, z: 63 }),
      dimensionId: overworld,
      material: stone,
    });
    env.fill.execute({ playerId, style: "fill" });
    let last = 0;
    for (let i = 0; i < 5; i++) {
      env.jobs.step(0);
      expect(env.world.writes - last).toBeLessThanOrEqual(
        BUILD_SPEC.blocksPerTick,
      );
      last = env.world.writes;
    }
    expect(last).toBeGreaterThan(0);
  });

  it("lets two players' jobs both progress within two steps", () => {
    const env = setup();
    for (const p of [playerId, otherPlayerId]) {
      const s = env.repo.getOrCreate(p);
      const y = p === playerId ? 0 : 100;
      selectBetween(s, {
        from: cellOf({ x: 0, y, z: 0 }),
        to: cellOf({ x: 63, y: y + 3, z: 63 }),
        dimensionId: overworld,
        material: stone,
      });
      env.fill.execute({ playerId: p, style: "fill" });
    }
    env.jobs.step(0);
    env.jobs.step(1);
    expect(env.world.stateAt(overworld, cellOf({ x: 0, y: 0, z: 0 }))).toEqual(
      stone,
    );
    expect(
      env.world.stateAt(overworld, cellOf({ x: 0, y: 100, z: 0 })),
    ).toEqual(stone);
  });
});

describe("edit use cases", () => {
  it("refuses without a selection and when busy", () => {
    const env = setup();
    env.fill.execute({ playerId, style: "fill" });
    env.copy.execute({ playerId });
    env.undo.execute({ playerId });
    expect(env.feedback.messages.map((m) => m.message)).toEqual([
      "noSelection",
      "noSelection",
      "nothingToUndo",
    ]);
    env.repo.getOrCreate(playerId).clearSelection();
    env.feedback.messages = [];
    select(env, playerId, 2);
    env.fill.execute({ playerId, style: "fill" });
    select(env, playerId, 2);
    env.fill.execute({ playerId, style: "fill" });
    env.undo.execute({ playerId });
    expect(env.feedback.messages.map((m) => m.message)).toEqual([
      "building",
      "busy",
      "busy",
    ]);
    const session = env.repo.getOrCreate(playerId);
    session.abortEdit();
    session.beginEdit("terrain");
    env.fill.execute({ playerId, style: "fill" });
    env.undo.execute({ playerId });
    expect(env.feedback.messages.slice(-2).map((m) => m.message)).toEqual([
      "busyTerrain",
      "busyTerrain",
    ]);
  });

  it("refuses a selection larger than the edit limit", () => {
    const env = setup();
    const s = env.repo.getOrCreate(playerId);
    selectBetween(s, {
      from: cellOf({ x: 0, y: 0, z: 0 }),
      to: cellOf({ x: 399, y: 0, z: 399 }),
      dimensionId: overworld,
      material: stone,
    });
    env.fill.execute({ playerId, style: "fill" });
    expect(env.feedback.messages.at(-1)?.message).toBe("tooLarge");
  });

  it("captures the full confirmed box without reading cells", () => {
    const env = setup();
    env.world.put(cellOf({ x: 0, y: 64, z: 0 }), dirt);
    env.world.unreadableCells.add(cellKey(cellOf({ x: 1, y: 64, z: 0 })));
    select(env, playerId, 2);
    confirmForCopy(env);
    env.copy.execute({ playerId });
    expect(env.repo.get(playerId)?.clipboard?.blockCount).toBe(4);
    expect(env.world.writes).toBe(0);
  });

  it("refuses a paste as a whole when one cell is protected", () => {
    const env = setup();
    env.world.put(cellOf({ x: 0, y: 64, z: 0 }), dirt);
    select(env, playerId, 2);
    confirmForCopy(env);
    env.copy.execute({ playerId });
    expect(env.feedback.messages.at(-1)?.message).toBe("copied");
    env.world.protectedCells.add(cellKey(cellOf({ x: 1, y: 64, z: 1 })));
    env.paste.execute({
      playerId,
      dimensionId: overworld,
      target: pasteTarget(
        env.repo.get(playerId)?.clipboard ??
          structureClipboard(
            cellBox(cellOf({ x: 0, y: 0, z: 0 }), cellOf({ x: 0, y: 0, z: 0 })),
            () => stone,
          ),
        {
          dimensionId: overworld,
          cell: cellOf({ x: 0, y: 63, z: 0 }),
          face: "up",
          facing: "east",
        },
        turnBetween(
          (
            env.repo.get(playerId)?.clipboard ??
            structureClipboard(
              cellBox(
                cellOf({ x: 0, y: 0, z: 0 }),
                cellOf({ x: 0, y: 0, z: 0 }),
              ),
              () => stone,
            )
          ).facing,
          "east",
        ),
      ),
    });
    expect(env.feedback.messages.at(-1)?.message).toBe("pasteBlocked");
    expect(env.repo.get(playerId)?.isEditing).toBe(false);
    expect(env.world.writes).toBe(0);
  });

  it("drops a job whose session was removed", () => {
    const env = setup();
    const s = env.repo.getOrCreate(playerId);
    selectBetween(s, {
      from: cellOf({ x: 0, y: 0, z: 0 }),
      to: cellOf({ x: 63, y: 3, z: 63 }),
      dimensionId: overworld,
      material: stone,
    });
    env.fill.execute({ playerId, style: "fill" });
    env.jobs.step(0);
    const written = env.world.writes;
    env.repo.remove(playerId);
    env.jobs.step(1);
    env.jobs.step(2);
    expect(env.world.writes).toBe(written);
  });

  it("undoes only what was written when the engine refused some cells", () => {
    const env = setup();
    env.world.refusedCells.add(cellKey(cellOf({ x: 1, y: 64, z: 1 })));
    select(env, playerId, 3);
    env.fill.execute({ playerId, style: "fill" });
    runAll(env);
    expect(env.feedback.messages.at(-1)).toEqual({
      message: "editDoneCount",
      count: 8,
    });
    env.undo.execute({ playerId });
    runAll(env);
    expect(
      snapshot(env.world, 3).every(
        (s) => s === JSON.stringify(blockStateOf("minecraft:air")),
      ),
    ).toBe(true);
    expect(env.feedback.messages.at(-1)).toEqual({
      message: "undoDone",
      count: 8,
    });
  });
});

it.each([false, true])(
  "discards a snapshot evicted by a cell completion (failure: %s)",
  (fail) => {
    const e = setup();
    const session = e.repo.getOrCreate(playerId);
    const box = cellBox(
      cellOf({ x: 0, y: 64, z: 0 }),
      cellOf({ x: 0, y: 64, z: 0 }),
    );
    const handle = e.structures.capture(overworld, box, playerId, "exact");
    if (handle === "tooLarge" || handle === "unreadable")
      throw new Error(handle);
    session.recordSnapshot({ dimensionId: overworld, box, handle });
    for (let i = 1; i < BUILD_SPEC.undoDepth; i++)
      session.finishEdit(
        {
          dimensionId: overworld,
          changes: [
            { cell: cellOf({ x: i, y: 64, z: 0 }), before: dirt, after: stone },
          ],
        },
        "undoable",
      );
    e.structures.calls.length = 0;
    session.beginEdit();
    e.jobs.start(
      playerId,
      overworld,
      {
        *[Symbol.iterator]() {
          yield { cell: box.min, after: stone };
          if (fail) throw new Error("plan failed after a write");
        },
      },
      "undoable",
    );
    runAll(e);
    expect(e.structures.calls).toEqual([{ kind: "discard", handle }]);
    expect(session.isEditing).toBe(false);
    expect(e.structures.live.has(handle)).toBe(false);
  },
);

it("finishes a cell job once with feedback when discarding an evicted snapshot throws", () => {
  const e = setup();
  const session = e.repo.getOrCreate(playerId);
  const box = cellBox(
    cellOf({ x: 0, y: 64, z: 0 }),
    cellOf({ x: 0, y: 64, z: 0 }),
  );
  const handle = e.structures.capture(overworld, box, playerId, "exact");
  if (handle === "tooLarge" || handle === "unreadable") throw new Error(handle);
  session.recordSnapshot({ dimensionId: overworld, box, handle });
  for (let i = 1; i < BUILD_SPEC.undoDepth; i++)
    session.finishEdit(
      {
        dimensionId: overworld,
        changes: [
          { cell: cellOf({ x: i, y: 64, z: 0 }), before: dirt, after: stone },
        ],
      },
      "undoable",
    );
  e.structures.discard = () => {
    throw new Error("discard failed");
  };
  session.beginEdit();
  e.jobs.start(
    playerId,
    overworld,
    [{ cell: box.min, after: stone }],
    "undoable",
  );
  runAll(e);
  expect(e.feedback.messages.at(-1)?.count).toBe(1);
  let jobRecords = 0;
  for (;;) {
    const entry = session.takeUndo();
    if (typeof entry === "string") break;
    if (entry.kind === "cells" && entry.record.changes[0]?.cell.x === 0)
      jobRecords++;
  }
  expect(jobRecords).toBe(1);
  expect(session.isEditing).toBe(false);
});
