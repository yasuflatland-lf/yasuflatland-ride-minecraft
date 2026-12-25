import { expect, it, vi } from "vitest";
import { startUndoableBuild } from "../../../src/application/build/startUndoableBuild";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { boxOf } from "../../../src/domain/build/box";
import { cornerTaps } from "../../../src/domain/build/flow/taps";
import { selectionOf } from "../../../src/domain/build/selection";
import { BuildSession } from "../../../src/domain/build/session";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { FakeFeedback, overworld } from "./fakes";

function setup() {
  const playerId = asPlayerId("alex");
  const session = new BuildSession(playerId);
  const feedback = new FakeFeedback();
  const jobs = { start: vi.fn() };
  const box = boxOf(cellOf({ x: 0, y: 0, z: 0 }), cellOf({ x: 1, y: 1, z: 1 }));
  const start = (count: number) =>
    startUndoableBuild(
      { feedback, jobs },
      {
        playerId,
        session,
        count,
        plan: [],
        selectionBefore: box,
        selectionBeforeTaps: cornerTaps(box),
        after: selectionOf(overworld, box, blockStateOf("minecraft:stone")),
        taps: cornerTaps(box),
      },
    );
  return { session, feedback, jobs, start };
}

it("refuses an edit above maxVolume before selecting the box or starting a job", () => {
  const { session, feedback, jobs, start } = setup();
  const count = BUILD_SPEC.maxVolume + 1;
  expect(start(count)).toBe(false);
  expect(feedback.messages).toMatchObject([{ message: "tooLarge", count }]);
  expect(jobs.start).not.toHaveBeenCalled();
  expect(session.confirmedBox).toBeUndefined();
  expect(session.isEditing).toBe(false);
});

it("releases the session and rethrows when starting the job fails", () => {
  const { session, jobs, start } = setup();
  jobs.start.mockImplementation(() => {
    throw new Error("job unavailable");
  });
  expect(() => start(1)).toThrow("job unavailable");
  expect(session.isEditing).toBe(false);
  expect(session.hasHistory).toBe(false);
});
