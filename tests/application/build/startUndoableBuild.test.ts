import { expect, it, vi } from "vitest";
import { startUndoableBuild } from "../../../src/application/build/startUndoableBuild";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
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
  const box = cellBox(
    cellOf({ x: 0, y: 0, z: 0 }),
    cellOf({ x: 1, y: 1, z: 1 }),
  );
  const readAfter = vi.fn(() =>
    selectionOf(overworld, box, blockStateOf("minecraft:stone")),
  );
  const readTaps = vi.fn(() => cornerTaps(box));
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
        get after() {
          return readAfter();
        },
        get taps() {
          return readTaps();
        },
      },
    );
  return { session, feedback, jobs, start, readAfter, readTaps };
}

it("skips both selection getters for oversized and busy edits", () => {
  const { session, start, readAfter, readTaps } = setup();
  expect(start(BUILD_SPEC.maxVolume + 1)).toBe(false);
  session.beginEdit();
  expect(start(1)).toBe(false);
  expect(readAfter).not.toHaveBeenCalled();
  expect(readTaps).not.toHaveBeenCalled();
  expect(session.isEditing).toBe(true);
});

it("refuses an edit above maxVolume before selecting the box or starting a job", () => {
  const { session, feedback, jobs, start } = setup();
  const count = BUILD_SPEC.maxVolume + 1;
  expect(start(count)).toBe(false);
  expect(feedback.messages).toMatchObject([{ message: "tooLarge", count }]);
  expect(jobs.start).not.toHaveBeenCalled();
  expect(session.confirmedBox).toBeUndefined();
  expect(session.isEditing).toBe(false);
});

it.each(["after", "taps"] as const)(
  "releases the session and rethrows when reading %s fails",
  (field) => {
    const { session, start, readAfter, readTaps } = setup();
    const getter = field === "after" ? readAfter : readTaps;
    const error = new Error("selection unavailable");
    getter.mockImplementation(() => {
      throw error;
    });
    expect(() => start(1)).toThrow(error);
    expect(session.isEditing).toBe(false);
    expect(session.hasHistory).toBe(false);
  },
);

it("releases the session and rethrows when starting the job fails", () => {
  const { session, jobs, start } = setup();
  jobs.start.mockImplementation(() => {
    throw new Error("job unavailable");
  });
  expect(() => start(1)).toThrow("job unavailable");
  expect(session.isEditing).toBe(false);
  expect(session.hasHistory).toBe(false);
});
