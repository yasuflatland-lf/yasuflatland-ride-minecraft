import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { EditJobs } from "../../../src/application/build/editJobs";
import {
  type PlanStep,
  SCAN_STEP,
} from "../../../src/domain/build/edit/change";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { asPlayerId } from "../../../src/domain/shared/ids";
import {
  FakeBuildPlayers,
  FakeFeedback,
  FakeSessions,
  FakeWorld,
  overworld,
} from "./fakes";

function stepsInTick(failures: readonly number[]): number {
  const repo = new FakeSessions();
  const jobs = new EditJobs(
    repo,
    new FakeWorld(),
    new FakeFeedback(),
    { warn: vi.fn() },
    new FakeBuildPlayers(),
  );
  let taken = 0;
  function* plan(throwAfter: number): Generator<PlanStep> {
    for (let i = 0; i < throwAfter; i++) {
      taken++;
      yield SCAN_STEP;
    }
    throw new Error("plan failed");
  }

  for (const [index, throwAfter] of failures.entries()) {
    const player = asPlayerId(String(index));
    expect(repo.getOrCreate(player).beginEdit()).toBeUndefined();
    jobs.start(player, overworld, plan(throwAfter), "undoable");
  }
  jobs.step(0);
  return taken;
}

describe("EditJobs tick budget", () => {
  it("bounds total steps across failing and endless plans", async () => {
    const throwAfter = fc.oneof(
      fc.integer({ min: 0, max: BUILD_SPEC.blocksPerTick }),
      fc.constant(Infinity),
    );
    await fc.assert(
      fc.property(
        fc.array(throwAfter, { minLength: 1, maxLength: 4 }),
        (failures) => {
          expect(stepsInTick(failures)).toBeLessThanOrEqual(
            BUILD_SPEC.blocksPerTick,
          );
        },
      ),
    );
  });

  it("charges 2,000 steps before a failure alongside an endless job", () => {
    expect(stepsInTick([2_000, Infinity])).toBe(BUILD_SPEC.blocksPerTick);
  });
});
