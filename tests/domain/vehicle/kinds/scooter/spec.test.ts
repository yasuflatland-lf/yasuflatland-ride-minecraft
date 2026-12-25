import { expect, it } from "vitest";
import {
  SCOOTER_SPEC,
  SCOOTER_TRANSFORMING,
} from "../../../../../src/domain/vehicle/kinds/scooter/spec";

it("fits the probes and body inside their envelopes", () => {
  expect(SCOOTER_TRANSFORMING.stepLaneOffset).toBeGreaterThan(0);
  expect(SCOOTER_TRANSFORMING.stepLaneOffset).toBeLessThan(
    SCOOTER_SPEC.bodyHalfWidth,
  );
  expect(SCOOTER_SPEC.footprint).toBeGreaterThanOrEqual(
    Math.hypot(SCOOTER_SPEC.bodyFront, SCOOTER_SPEC.bodyHalfWidth),
  );
});

it("omits tuning for capabilities the scooter lacks", () => {
  // @ts-expect-error The scooter has no maxWaterSpeed tuning.
  expect(SCOOTER_SPEC.maxWaterSpeed).toBeUndefined();
  // @ts-expect-error The scooter has no waterDrag tuning.
  expect(SCOOTER_SPEC.waterDrag).toBeUndefined();
  // @ts-expect-error The scooter has no submarineStepProbeDrop tuning.
  expect(SCOOTER_SPEC.submarineStepProbeDrop).toBeUndefined();
});
