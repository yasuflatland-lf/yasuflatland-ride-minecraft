import { expect, it, vi } from "vitest";
import {
  bowBlocked,
  icebreakerColumns,
} from "../../src/domain/vehicle/kinds/sportsboat/icebreaker";
import { SPORTSBOAT_SPEC } from "../../src/domain/vehicle/kinds/sportsboat/spec";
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

it("covers the new hull from stern to bow at the icebreaker wall", () => {
  expect(ICEBREAKER_LAYOUT).toEqual({
    start: { x: 36.5, z: 35.5, yaw: -90 },
    wallX: 38,
    wallMinZ: 34,
    wallMaxZ: 36,
    highSideZ: 38,
    strip: { minX: 32, maxX: 43, minZ: 31, maxZ: 39 },
  });
});

it("puts the wall in the bow probes and checks every first-cut column for liquid loss", () => {
  const { start, wallX, wallMinZ, wallMaxZ, highSideZ, strip } =
    ICEBREAKER_LAYOUT;
  const pose = { ...start, y: -SPORTSBOAT_SPEC.deckDraft };
  const detects = (z: number) =>
    bowBlocked(
      pose,
      start.yaw,
      (offset) =>
        Math.floor(start.x + offset.x) === wallX &&
        Math.floor(start.z + offset.z) === z,
    );
  for (let z = wallMinZ; z <= wallMaxZ; z++) expect(detects(z)).toBe(true);
  expect(detects(highSideZ)).toBe(false);

  const columns = icebreakerColumns(pose, start.yaw);
  const side = columns.find((cell) => cell.x === wallX && cell.z === highSideZ);
  expect(side).toMatchObject({ bottom: -1, height: 5 });
  const liquidChecks = [];
  for (let x = strip.minX; x <= strip.maxX; x++)
    for (let z = strip.minZ; z <= strip.maxZ; z++) liquidChecks.push({ x, z });
  expect(columns.map(({ x, z }) => ({ x, z }))).toEqual(liquidChecks);
});

it("preserves the radar boat pool bounds", () => {
  expect(SPORTSBOAT_RADAR_POOL).toEqual({
    minX: 50,
    minZ: 1,
    maxX: 60,
    maxZ: 10,
  });
});
