import { expect, it, vi } from "vitest";
import { ConfirmShape } from "../../../src/application/build/confirmShape";
import { StopTerrain } from "../../../src/application/build/stopTerrain";
import { WAIT_STEP } from "../../../src/domain/build/edit/change";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { buildFixture } from "../../support/buildFixture";
import { selectBetween } from "../../support/buildSession";
import { playerId, stone } from "../../support/buildValues";
import { overworld } from "./fakes";

const change = (x: number) => ({
  cell: cellOf({ x, y: 60, z: 0 }),
  after: stone,
});

it("stops only the owner's job, keeps partial writes and accepts a following Fill", () => {
  const { repo, session, world, feedback, jobs } = buildFixture();
  const stop = new StopTerrain(jobs, feedback);
  const other = asPlayerId("other");
  const otherSession = repo.getOrCreate(other);
  const from = change(0).cell;
  selectBetween(session, {
    dimensionId: overworld,
    from,
    to: change(1).cell,
    material: stone,
  });
  const flow = session.flow;
  session.beginEdit("terrain");
  const count = BUILD_SPEC.blocksPerTick;
  jobs.start(
    playerId,
    overworld,
    Array.from({ length: count + 1 }, (_, x) => change(x)),
    "irreversible",
  );
  jobs.step(0);
  otherSession.beginEdit("terrain");
  jobs.start(other, overworld, [change(-1)], "irreversible");
  const update = vi.spyOn(repo, "update");
  stop.execute({ playerId, reason: "menu" });
  expect(update).toHaveBeenCalledExactlyOnceWith(session, expect.any(Function));
  expect(feedback.messages).toEqual([{ message: "editDoneCount", count }]);
  expect(feedback.notices).toEqual([]);
  expect(session.runningEdit).toBeUndefined();
  expect(session.isEditing).toBe(false);
  expect(session.flow).toBe(flow);
  expect(session.hasHistory).toBe(false);
  expect(otherSession.runningEdit).toBe("terrain");
  jobs.step(1);
  expect(world.writes).toBe(count + 1);
  expect(world.isAir(overworld, change(count).cell)).toBe(true);
  expect(world.stateAt(overworld, from)).toEqual(stone);
  expect(otherSession.isEditing).toBe(false);
  new ConfirmShape(repo, feedback, jobs).execute({ playerId, style: "fill" });
  expect(session.runningEdit).toBe("edit");
  jobs.step(2);
  expect(session.isEditing).toBe(false);
});

it.each(["menu", "dimension"] as const)(
  "stops a sleeping job from %s without a later completion or idle notice",
  (reason) => {
    const { session, world, feedback, jobs } = buildFixture();
    const stop = new StopTerrain(jobs, feedback);
    session.beginEdit("terrain");
    jobs.start(
      playerId,
      overworld,
      [change(0), WAIT_STEP, change(1)],
      "irreversible",
    );
    jobs.step(0);
    expect(feedback.notices).toEqual([{ notice: "terrainWaiting", chunks: 0 }]);
    stop.execute({ playerId, reason });
    stop.execute({ playerId, reason });
    jobs.step(BUILD_SPEC.terrainIdleTicks);
    expect(session.runningEdit).toBeUndefined();
    expect(world.writes).toBe(1);
    expect(feedback.messages).toEqual(
      reason === "menu" ? [{ message: "editDoneCount", count: 1 }] : [],
    );
    expect(feedback.notices).toEqual([
      { notice: "terrainWaiting", chunks: 0 },
      ...(reason === "dimension"
        ? [{ notice: "terrainDimensionEnd", count: 1 }]
        : []),
    ]);
  },
);

it("does nothing for a missing session, an idle session or a regular edit", () => {
  const { session, world, feedback, jobs } = buildFixture();
  const stop = new StopTerrain(jobs, feedback);
  stop.execute({ playerId: asPlayerId("missing"), reason: "menu" });
  stop.execute({ playerId, reason: "dimension" });
  session.beginEdit();
  jobs.start(playerId, overworld, [change(0)], "undoable");
  stop.execute({ playerId, reason: "menu" });
  stop.execute({ playerId, reason: "dimension" });
  expect(session.runningEdit).toBe("edit");
  expect(feedback.messages).toEqual([]);
  expect(feedback.notices).toEqual([]);
  jobs.step(0);
  expect(world.writes).toBe(1);
  expect(session.hasHistory).toBe(true);
});

it.each([false, true])(
  "attempts owner escape on Stop and isolates a failed move (%s)",
  (fails) => {
    const { session, players, log, jobs, feedback } = buildFixture();
    const feet = change(0).cell;
    players.occupants.set(playerId, { dimensionId: overworld, feet });
    if (fails)
      vi.spyOn(players, "moveTo").mockImplementation(() => {
        throw new Error("move failed");
      });
    session.beginEdit("terrain");
    jobs.start(playerId, overworld, [change(0), WAIT_STEP], "irreversible");
    jobs.step(0);
    expect(jobs.stopTerrain(playerId)).toBe(1);
    expect(session.runningEdit).toBeUndefined();
    expect(log.warn).toHaveBeenCalledTimes(fails ? 1 : 0);
    expect(players.moves).toEqual(
      fails ? [] : [{ playerId, cell: cellOf({ ...feet, y: feet.y + 1 }) }],
    );
    expect(feedback.messages).toEqual([]);
    expect(jobs.stopTerrain(playerId)).toBeUndefined();
  },
);

it("reports zero when stopped before the first tick", () => {
  const { session, feedback, jobs } = buildFixture();
  session.beginEdit("terrain");
  jobs.start(playerId, overworld, [change(0)], "irreversible");
  new StopTerrain(jobs, feedback).execute({ playerId, reason: "menu" });
  expect(feedback.messages).toEqual([{ message: "editDoneCount", count: 0 }]);
});
