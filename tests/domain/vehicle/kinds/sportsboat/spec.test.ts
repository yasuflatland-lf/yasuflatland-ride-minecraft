import { expect, it } from "vitest";
import { SPORTSBOAT_SPEC } from "../../../../../src/domain/vehicle/kinds/sportsboat/spec";

it("keeps hull floor tolerance below half a block", () => {
  const { floorEpsilon } = SPORTSBOAT_SPEC.icebreaker;
  expect(floorEpsilon).toBeGreaterThanOrEqual(0);
  expect(floorEpsilon).toBeLessThan(0.5);
});
