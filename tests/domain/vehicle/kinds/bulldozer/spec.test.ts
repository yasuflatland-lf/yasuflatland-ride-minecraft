import { expect, it } from "vitest";
import {
  BULLDOZER_SPEC as S,
  BULLDOZER_TRANSFORMING as T,
} from "../../../../../src/domain/vehicle/kinds/bulldozer/spec";

it("keeps the step lanes inside the bulldozer's body", () => {
  expect(T.stepLaneOffset).toBeGreaterThan(0);
  expect(T.stepLaneOffset).toBeLessThan(S.bodyHalfWidth);
});

it("cuts the blade's strip and tunnels as high as the body (ADR 0137)", () => {
  expect(S.blade.bodyHeight).toBe(S.carHeight);
  expect(S.blade.halfWidth).toBe(S.bodyHalfWidth);
  expect(S.blade.far).toBeGreaterThan(S.bodyFront);
});

it("keeps blade feet slack below half a block", () => {
  expect(S.blade.feetSlack).toBeGreaterThanOrEqual(0);
  expect(S.blade.feetSlack).toBeLessThan(0.5);
});

it("pins the paver constraints its comments state (ADR 0181)", () => {
  expect(S.paver.trail).toBeGreaterThan(S.maxSpeed);
  expect(S.paver.flightGap).toBeGreaterThanOrEqual(Math.SQRT2);
  expect(S.paver.bodyHalf).toBeGreaterThanOrEqual(1.2 * Math.SQRT2);
});

it("omits tuning for capabilities the bulldozer lacks", () => {
  // @ts-expect-error The bulldozer has no bankRate tuning.
  expect(S.bankRate).toBeUndefined();
  // @ts-expect-error The bulldozer has no maxBank tuning.
  expect(S.maxBank).toBeUndefined();
  // @ts-expect-error The bulldozer has no bankSink tuning.
  expect(S.bankSink).toBeUndefined();
  // @ts-expect-error The bulldozer has no handbrakeGrip tuning.
  expect(S.handbrakeGrip).toBeUndefined();
  // @ts-expect-error The bulldozer has no creepSpeed tuning.
  expect(S.creepSpeed).toBeUndefined();
});
