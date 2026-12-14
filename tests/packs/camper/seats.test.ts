import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { turnedCorners } from "../../support/geometry";
import { areaCubes, bone } from "./helpers";

const camperEntity = JSON.parse(
  readFileSync("packs/yasu_ride_bp/entities/yasu_ride/camper.se.json", "utf8"),
)["minecraft:entity"];
it("keeps the camper's undocked collision box", () => {
  expect(
    camperEntity.component_groups["yasu_ride:undocked"][
      "minecraft:collision_box"
    ],
  ).toEqual({
    width: 3,
    height: 4,
  });
});

it("keeps seat_0 and seat_1 bones attached to the body at floor height", () => {
  for (const name of ["seat_0", "seat_1"]) {
    const seat = bone(name);
    expect(seat.parent).toBe("body");
    expect(seat.pivot).toEqual([0, 16, 0]);
    expect(
      areaCubes("cab_seats")
        .filter(({ owner }) => owner.name === name)
        .map(({ cube }) => cube),
    ).toEqual(seat.cubes);
  }
});

// Measured on the shipped model at commit c613e9bec before the plate rebuild (ADR 0070).
it.each([
  ["seat_0", -12.5, [-19.435152, -5.564034]],
  ["seat_1", 12.5, [5.564848, 19.435966]],
] as const)(
  "keeps the %s envelope, cushion and back heights",
  (name, center, xBounds) => {
    const seat = bone(name);
    const boxes = (seat.cubes ?? []).map((c) => turnedCorners(seat, c));
    const points = boxes.flat();
    const bounds = ([0, 1, 2] as const).flatMap((axis) => {
      const values = points.map((p) => p[axis]);
      return [Math.min(...values), Math.max(...values)];
    });
    for (const [i, expected] of [
      ...xBounds,
      16.1,
      43.864136,
      -41.223851,
      -25.385223,
    ].entries())
      expect(Math.abs((bounds[i] ?? NaN) - expected)).toBeLessThanOrEqual(0.25);
    expect(
      Math.abs(((bounds[0] ?? NaN) + (bounds[1] ?? NaN)) / 2 - center),
    ).toBeLessThan(0.002);
    const top = (corners: typeof points) =>
      Math.max(...corners.map((p) => p[1]));
    expect(Math.abs(top(points) - 43.864136)).toBeLessThanOrEqual(0.1);
    // Sample ahead of the belt and hinges, including the raised sides.
    const pan = boxes.filter((box) => box.some((p) => p[2] < -35));
    expect(Math.abs(top(pan.flat()) - 28.050598)).toBeLessThanOrEqual(0.1);
    const spans = (box: typeof points, axis: 0 | 2, value: number) =>
      box.some((p) => p[axis] <= value) && box.some((p) => p[axis] >= value);
    const cushion = boxes.filter(
      (box) => top(box) < 29 && spans(box, 0, center) && spans(box, 2, -35.1),
    );
    expect(Math.abs(top(cushion.flat()) - 27.555)).toBeLessThanOrEqual(0.1);
  },
);

it("mirrors the two seats across the cab within the model's serialization precision", () => {
  const corners = (name: string, sign: number) => {
    const seat = bone(name);
    return (seat.cubes ?? []).map((c) =>
      turnedCorners(seat, c).map(([x, y, z]) => [sign * x, y, z]),
    );
  };
  const right = corners("seat_0", -1);
  const left = corners("seat_1", 1);
  expect(left).toHaveLength(right.length);
  for (const [index, box] of right.entries()) {
    const other = left[index] ?? [];
    for (const point of box)
      expect(
        other.some((q) =>
          point.every((v, i) => Math.abs(v - (q[i] ?? NaN)) < 0.003),
        ),
      ).toBe(true);
  }
});
