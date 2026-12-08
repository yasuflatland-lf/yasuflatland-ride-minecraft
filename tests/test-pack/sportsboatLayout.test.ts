import { expect, it, vi } from "vitest";
import { SPORTSBOAT_RADAR_POOL } from "../../src/test-pack/scenarios/radar";
import {
  BOAT_DOCK_TEST,
  BOAT_FLOAT_DRAFT,
  ICEBREAKER_LAYOUT,
} from "../../src/test-pack/scenarios/sportsboat";

vi.mock("@minecraft/server", () => ({}));

it("preserves the dock floor and cleanup radii", () => {
  expect(BOAT_DOCK_TEST.floorRadius).toBe(3);
  expect(BOAT_DOCK_TEST.clearRadius).toBe(4);
});

it("preserves the draft bounds around the resting hull", () => {
  expect(BOAT_FLOAT_DRAFT).toEqual({ min: 0.3, max: 0.6 });
});

it("preserves the icebreaker spawn and wall coordinates", () => {
  expect(ICEBREAKER_LAYOUT).toEqual({
    start: { x: 35.5, z: 35.5, yaw: -90 },
    wallX: 37,
  });
});

it("preserves the radar boat pool bounds", () => {
  expect(SPORTSBOAT_RADAR_POOL).toEqual({
    minX: 50,
    minZ: 1,
    maxX: 60,
    maxZ: 10,
  });
});
