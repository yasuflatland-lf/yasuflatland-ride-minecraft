import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { EditJobs } from "../../../src/application/build/editJobs";
import { blockStateOf } from "../../../src/domain/build/blockState";
import {
  type EditPlan,
  type PlanStep,
  SCAN_STEP,
  type StepReply,
  WAIT_STEP,
} from "../../../src/domain/build/edit/change";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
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

const owner = asPlayerId("owner");
const {
  blocksPerTick,
  terrainRetryTicks: retry,
  terrainIdleTicks: idle,
} = BUILD_SPEC;
const change = (x: number) => ({
  cell: cellOf({ x, y: 0, z: 0 }),
  after: blockStateOf("minecraft:stone"),
});

function setup(plan: EditPlan, pendingChunks?: () => number) {
  const repo = new FakeSessions();
  const world = new FakeWorld();
  const feedback = new FakeFeedback();
  const players = new FakeBuildPlayers();
  const jobs = new EditJobs(repo, world, feedback, { warn: vi.fn() }, players);
  const session = repo.getOrCreate(owner);
  session.beginEdit();
  jobs.start(
    owner,
    overworld,
    plan,
    "irreversible",
    {},
    undefined,
    pendingChunks ? { pendingChunks } : undefined,
  );
  return { jobs, repo, session, feedback, world, players };
}

it("gives all unused steps to another job and resumes on the first eligible tick", () => {
  const turn = fc.record({
    writes: fc.array(fc.boolean(), { maxLength: 12 }),
    late: fc.integer({ min: 0, max: retry }),
  });
  fc.assert(
    fc.property(fc.array(turn, { minLength: 1, maxLength: 6 }), (turns) => {
      let steps = 0;
      let waits = 0;
      function* plan(): EditPlan {
        for (const turn of turns) {
          for (const write of turn.writes) {
            steps++;
            yield write ? change(steps) : SCAN_STEP;
          }
          waits++;
          yield WAIT_STEP;
        }
      }
      let otherSteps = 0;
      function* otherPlan(): EditPlan {
        while (true) {
          otherSteps++;
          yield SCAN_STEP;
        }
      }
      const { repo, jobs, session, players } = setup(plan());
      const other = asPlayerId("other");
      repo.getOrCreate(other).beginEdit();
      jobs.start(other, overworld, otherPlan(), "irreversible");
      const occupant = vi.spyOn(players, "occupantOf");
      let tick = 37;
      let expectedSteps = 0;
      for (const [index, turn] of turns.entries()) {
        otherSteps = 0;
        jobs.step(tick);
        expectedSteps += turn.writes.length;
        expect(steps).toBe(expectedSteps);
        expect(waits).toBe(index + 1);
        expect(otherSteps).toBe(blocksPerTick - turn.writes.length);
        for (const offset of [1, retry - 1]) {
          occupant.mockClear();
          otherSteps = 0;
          jobs.step(tick + offset);
          expect(steps).toBe(expectedSteps);
          expect(waits).toBe(index + 1);
          expect(session.isEditing).toBe(true);
          expect(otherSteps).toBe(blocksPerTick);
          expect(occupant.mock.calls).toEqual([[other]]);
        }
        tick += retry + turn.late;
      }
      jobs.step(tick);
      expect(session.isEditing).toBe(false);
    }),
  );
});

it("ends on the first idle wait measured from the first tick or the latest actual write", () => {
  fc.assert(
    fc.property(
      fc.nat(100000),
      fc.array(fc.integer({ min: retry, max: idle - 1 }), { maxLength: 6 }),
      fc.integer({ min: 0, max: retry }),
      (start, gaps, late) => {
        function* plan(): EditPlan {
          yield WAIT_STEP;
          for (const i of gaps.keys()) {
            yield change(i);
            yield WAIT_STEP;
          }
          while (true) {
            yield SCAN_STEP;
            yield change(-1);
            yield change(-2);
            yield WAIT_STEP;
          }
        }
        const { world, session, jobs, feedback } = setup(plan());
        world.refusedCells.add(cellKey(change(-1).cell));
        world.unreadableCells.add(cellKey(change(-2).cell));
        function stillRunning(tick: number) {
          jobs.step(tick);
          expect(session.isEditing).toBe(true);
          expect(feedback.notices).toEqual([
            { notice: "terrainWaiting", chunks: 0 },
          ]);
        }
        let last = start;
        stillRunning(last);
        for (const gap of gaps) {
          last += gap;
          stillRunning(last);
        }
        expect(world.writes).toBe(gaps.length);
        const beforeDeadline = last + idle - Math.max(1, retry - late);
        stillRunning(beforeDeadline);
        jobs.step(beforeDeadline + retry);
        expect(session.isEditing).toBe(false);
        expect(session.hasHistory).toBe(false);
        expect(feedback.messages).toEqual([]);
        expect(feedback.notices).toEqual([
          { notice: "terrainWaiting", chunks: 0 },
          { notice: "terrainIdleEnd", count: gaps.length },
        ]);
      },
    ),
  );
});

it("keeps scanning past the idle deadline until the first wait", () => {
  function* plan(): EditPlan {
    for (let i = 0; i < blocksPerTick * 2; i++) yield SCAN_STEP;
    yield WAIT_STEP;
  }
  const { jobs, session, feedback } = setup(plan());
  jobs.step(100);
  jobs.step(100 + idle);
  expect(session.isEditing).toBe(true);
  jobs.step(101 + idle);
  expect(session.isEditing).toBe(false);
  expect(feedback.notices).toEqual([
    { notice: "terrainWaiting", chunks: 0 },
    { notice: "terrainIdleEnd", count: 0 },
  ]);
});

it("returns with every job asleep and sends waiting once and completion in both channels", () => {
  const pending = vi.fn(() => 9);
  const { jobs, feedback, session } = setup(
    [WAIT_STEP, WAIT_STEP, change(1)],
    pending,
  );
  jobs.step(0);
  jobs.step(1);
  jobs.step(retry);
  expect(session.isEditing).toBe(true);
  jobs.step(2 * retry);
  expect(pending).toHaveBeenCalledTimes(1);
  expect(feedback.notices).toEqual([
    { notice: "terrainWaiting", chunks: 9 },
    { notice: "terrainDone", count: 1 },
  ]);
  expect(feedback.messages).toEqual([{ message: "editDoneCount", count: 1 }]);
});

it("finishes without a chat notice when the job never waited", () => {
  const { jobs, feedback } = setup([change(0)]);
  jobs.step(0);
  expect(feedback.notices).toEqual([]);
  expect(feedback.messages).toEqual([{ message: "editDoneCount", count: 1 }]);
});

it("preserves unreadable replies across ticks and clears them after scans, waits and other writes", () => {
  const replies: StepReply[] = [];
  function* plan(): Generator<PlanStep, void, StepReply> {
    for (let i = 1; i < blocksPerTick; i++) yield SCAN_STEP;
    for (const step of [
      change(0),
      SCAN_STEP,
      change(0),
      WAIT_STEP,
      change(0),
      change(1),
      change(2),
      change(2),
    ] as const)
      replies.push(yield step);
  }
  const { jobs, world } = setup(plan());
  world.unreadableCells.add(cellKey(change(0).cell));
  world.refusedCells.add(cellKey(change(1).cell));
  jobs.step(0);
  expect(replies).toEqual([]);
  jobs.step(1);
  jobs.step(1 + retry);
  expect(replies).toEqual([
    "unreadable",
    undefined,
    "unreadable",
    undefined,
    "unreadable",
    undefined,
    undefined,
    undefined,
  ]);
});

it("discards a sleeping job on the first step without its player's session", () => {
  const { repo, jobs, world } = setup([WAIT_STEP, change(0)]);
  jobs.step(0);
  repo.remove(owner);
  jobs.step(1);
  const replacement = repo.getOrCreate(owner);
  replacement.beginEdit();
  jobs.step(retry);
  expect(world.writes).toBe(0);
  expect(replacement.isEditing).toBe(true);
});

it("moves a buried owner to the first free cell when the job ends idle", () => {
  const write = change(0);
  const { jobs, players, feedback } = setup([write, WAIT_STEP, WAIT_STEP]);
  players.occupants.set(owner, { dimensionId: overworld, feet: write.cell });
  jobs.step(0);
  expect(players.moves).toEqual([]);
  jobs.step(idle);
  expect(players.moves).toEqual([
    { playerId: owner, cell: { ...write.cell, y: write.cell.y + 1 } },
  ]);
  expect(feedback.notices.at(-1)).toEqual({
    notice: "terrainIdleEnd",
    count: 1,
  });
});

it("isolates a failed watch and chat delivery from the edit and completion feedback", () => {
  function fail(): never {
    throw new Error("unavailable");
  }
  const { feedback, jobs, session, world } = setup(
    [WAIT_STEP, change(0)],
    fail,
  );
  const notice = vi.spyOn(feedback, "showNotice").mockImplementation(fail);
  jobs.step(0);
  jobs.step(retry);
  expect(notice).toHaveBeenCalledTimes(2);
  expect(world.writes).toBe(1);
  expect(session.isEditing).toBe(false);
  expect(feedback.messages).toEqual([{ message: "editDoneCount", count: 1 }]);
});
