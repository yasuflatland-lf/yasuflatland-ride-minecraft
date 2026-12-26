import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  frontFromDoors,
  isDoor,
} from "../../../../src/domain/build/placer/doors";
import { cellOf } from "../../../../src/domain/shared/cells";

const size = { x: 9, y: 6, z: 7 };
const door = (x: number, y: number, z: number) => cellOf({ x, y, z });

it.each([
  ["wooden_door", true],
  ["iron_door", true],
  ["oak_trapdoor", false],
  ["trapdoor", false],
] as const)("classifies %s", (id, expected) => {
  expect(isDoor(id)).toBe(expected);
  expect(isDoor(`minecraft:${id}`)).toBe(expected);
});

it.each([
  [[], undefined],
  [[door(4, 0, 0)], "north"],
  [[door(8, 0, 3)], "east"],
  [[door(4, 0, 1), door(0, 0, 3)], "west"],
  [[door(4, 0, 0), door(0, 0, 2), door(0, 0, 4)], "west"],
  [[door(4, 3, 0), door(0, 0, 3)], "west"],
  [[door(4, 0, 0), door(4, 0, 6)], "south"],
  [[door(0, 0, 6)], "south"],
] as const)("assigns doors %j to front %s", (doors, expected) => {
  expect(frontFromDoors(doors, size)).toBe(expected);
});

it("chooses the same front regardless of door discovery order", () => {
  const cell = fc
    .record({
      x: fc.integer({ min: 0, max: size.x - 1 }),
      y: fc.integer({ min: 0, max: size.y - 1 }),
      z: fc.integer({ min: 0, max: size.z - 1 }),
    })
    .map(cellOf);
  fc.assert(
    fc.property(fc.array(cell), (doors) => {
      expect(frontFromDoors([...doors].reverse(), size)).toBe(
        frontFromDoors(doors, size),
      );
    }),
  );
});
