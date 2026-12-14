import { describe, expect, it } from "vitest";
import { type Triple, turnedCorners } from "../../support/geometry";
import { areaCubes, bone, turn } from "./helpers";

describe("camper furniture model (ADR 0093)", () => {
  it("hinges the closed shower-toilet door on its rear edge at the aisle", () => {
    const door = bone("shower_door");
    expect(door.pivot).toEqual([-8, 0, 54]);
    expect(door.parent).toBe("body");
    expect(door.rotation).toBeUndefined();
    expect(door.cubes?.length).toBeGreaterThan(0);
    for (const cube of door.cubes ?? []) {
      const [ox = 0, , oz = 0] = cube.origin;
      const [sx = 0, , sz = 0] = cube.size;
      expect(oz).toBeGreaterThanOrEqual(42);
      expect(oz + sz).toBeLessThanOrEqual(54);
      expect(ox).toBeGreaterThanOrEqual(-9.2 - 1e-6);
      expect(ox + sx).toBeLessThanOrEqual(-7.4 + 1e-6);
    }
  });

  it("swings the open shower-toilet door into the aisle cell just in front of the rear wall, whose plate then takes taps on it (ADR 0118)", () => {
    const door = bone("shower_door");
    // The open angle of the camper's shower_door animation, checked above.
    const angle = -90;
    // The aisle cell (local 0, -3) spans x -8..8 and z 40..56; the rear wall cell's plate
    // starts at z 56, and the wall is laid in layers 1 to 3 (y 16..64).
    const WALL_FACE = 56;
    const GAP = 4;
    for (const cube of door.cubes ?? [])
      for (const corner of [0, 1].flatMap((i) =>
        [0, 1].flatMap((j) =>
          [0, 1].map((k) =>
            [i, j, k].map(
              (n, axis) =>
                (cube.origin[axis] ?? 0) + n * (cube.size[axis] ?? 0),
            ),
          ),
        ),
      )) {
        const [ox = 0, oy = 0, oz = 0] = turn(corner, door.pivot, [
          0,
          angle,
          0,
        ]);
        expect(ox).toBeGreaterThanOrEqual(-8 - 1e-6);
        expect(ox).toBeLessThanOrEqual(8 + 1e-6);
        expect(oy).toBeGreaterThanOrEqual(16);
        expect(oy).toBeLessThanOrEqual(64);
        expect(oz).toBeGreaterThanOrEqual(WALL_FACE - GAP);
        expect(oz).toBeLessThanOrEqual(WALL_FACE);
      }
  });
});

function bounds(points: Triple[]) {
  return ([0, 1, 2] as const).map((axis) => {
    const values = points.map((p) => p[axis]);
    return [Math.min(...values), Math.max(...values)] as const;
  });
}

const shower = areaCubes("shower").map(({ owner, cube }) => {
  const points = turnedCorners(owner, cube);
  return { owner, cube, points, box: bounds(points) };
});

it("preserves the shower envelope and keeps every rotated corner in its cell", () => {
  const body = shower.filter(({ owner }) => owner.name === "body");
  const expected = [-22.8, -8, 16, 60.8, 40.5, 55.53];
  const actual = bounds(body.flatMap(({ points }) => points)).flat();
  for (const [i, value] of expected.entries())
    expect(Math.abs((actual[i] ?? NaN) - value)).toBeLessThanOrEqual(0.25);
  for (const { cube, box } of shower) {
    expect((cube.rotation ?? []).filter(Boolean).length).toBeLessThanOrEqual(1);
    for (const [axis, low, high] of [
      [0, -22.8, -8],
      [1, 16, 60.8],
      [2, 40.5, 55.53],
    ] as const) {
      expect(box[axis]?.[0]).toBeGreaterThanOrEqual(low - 0.002);
      expect(box[axis]?.[1]).toBeLessThanOrEqual(high + 0.002);
    }
  }
});

it("keeps every rotated tile and fixture corner inside the shower cell", () => {
  const tolerance = 0.002;
  // Only the room structure touches the floor, aisle or front partition.
  const fixtures = shower.filter(
    ({ box: [x, y, z] }) =>
      y &&
      y[0] > 16 + tolerance &&
      x &&
      x[1] < -8 - tolerance &&
      z &&
      z[0] > 40.5 + tolerance,
  );
  expect(fixtures.length).toBeGreaterThan(40);
  for (const { cube, points } of fixtures) {
    const label = JSON.stringify(cube.origin);
    for (const [x, y, z] of points) {
      expect(x, label).toBeGreaterThanOrEqual(-22.8 - tolerance);
      expect(x, label).toBeLessThanOrEqual(-8.6 + tolerance);
      expect(y, label).toBeGreaterThanOrEqual(16.3 - tolerance);
      expect(y, label).toBeLessThanOrEqual(60.5 + tolerance);
      expect(z, label).toBeGreaterThanOrEqual(41.1 - tolerance);
      expect(z, label).toBeLessThanOrEqual(55.53 + tolerance);
    }
  }
});

it("centres the shower underside at the spray locator", () => {
  expect(bone("body").locators?.shower_head).toEqual([-20.5, 44.5, 53.75]);
  expect(
    shower.some(
      ({ owner, box: [x, y, z] }) =>
        owner.name === "body_cutout" &&
        y &&
        Math.abs(y[0] - 44.5) < 0.001 &&
        x &&
        z &&
        Math.abs(x[0] + x[1] + 41) < 0.001 &&
        Math.abs(z[0] + z[1] - 107.5) < 0.001,
    ),
  ).toBe(true);
});

it("keeps the inner tile planes and the full toilet seat surface", () => {
  const boxes = shower.map(({ box }) =>
    box.flat().map((v) => Number(v.toFixed(3))),
  );
  expect(boxes).toContainEqual([-20, -13, 22, 23, 45, 51]);
  for (const [axis, plane] of [
    [1, -22.705],
    [4, 55.455],
    [5, 41.195],
  ] as const) {
    const wall = boxes.filter(
      (b) => Math.abs((b[axis] ?? NaN) - plane) <= 0.002,
    );
    expect(Math.min(...wall.map((b) => b[2] ?? NaN))).toBe(16.3);
    expect(Math.max(...wall.map((b) => b[3] ?? NaN))).toBe(60.5);
  }
});

it("clears the door and both handles through the entire swing", () => {
  const door = bone("shower_door");
  for (let angle = 0; angle >= -90; angle--) {
    for (const cube of door.cubes ?? []) {
      const moving = bounds(
        turnedCorners({ ...door, rotation: [0, angle, 0] as Triple }, cube),
      );
      const overlap = shower.find(({ box }) =>
        box.every(([lo, hi], i) => {
          const span = moving[i];
          return span && span[0] < hi - 0.001 && span[1] > lo + 0.001;
        }),
      );
      expect(overlap, String(angle)).toBeUndefined();
    }
  }
});
