import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  type GhostBlock,
  placedGhosts,
} from "../../../../src/domain/build/ghost/block";
import { StructureScan } from "../../../../src/domain/build/placer/scan";
import { rotatedSize } from "../../../../src/domain/build/rotation/quarterTurn";
import { cellKey, cellOf } from "../../../../src/domain/shared/cells";

const origin = cellOf({ x: 0, y: 0, z: 0 });
const block: GhostBlock = {
  cell: origin,
  side: "south",
  shape: "panelEdge",
  look: "doorLower",
};

it("turns the minimum corner and panel edge clockwise", () => {
  const size = { x: 3, y: 1, z: 2 };
  expect(
    ([0, 1, 2, 3] as const).map(
      (turn) => placedGhosts([block], size, turn, origin)[0]?.cell,
    ),
  ).toEqual([
    origin,
    { x: 1, y: 0, z: 0 },
    { x: 2, y: 0, z: 1 },
    { x: 0, y: 0, z: 2 },
  ]);
  expect(placedGhosts([block], size, 1, origin)[0]?.side).toBe("west");
});

it("fills the rotated box exactly once", () => {
  const side = fc.integer({ min: 1, max: 6 });
  const coord = fc.integer({ min: -100, max: 100 });
  fc.assert(
    fc.property(
      fc.record({ x: side, y: side, z: side }),
      fc.constantFrom(...([0, 1, 2, 3] as const)),
      fc.record({ x: coord, y: coord, z: coord }).map(cellOf),
      (size, turn, min) => {
        const blocks: GhostBlock[] = [];
        for (let y = 0; y < size.y; y++)
          for (let z = 0; z < size.z; z++)
            for (let x = 0; x < size.x; x++)
              blocks.push({ ...block, cell: cellOf({ x, y, z }) });
        const placed = placedGhosts(blocks, size, turn, min);
        const box = rotatedSize(size, turn);
        expect(new Set(placed.map((b) => cellKey(b.cell))).size).toBe(
          blocks.length,
        );
        for (const { cell } of placed)
          for (const axis of ["x", "y", "z"] as const)
            expect(
              cell[axis] >= min[axis] && cell[axis] < min[axis] + box[axis],
            ).toBe(true);
      },
    ),
  );
});

it.each([
  ["north", false, false, "east"],
  ["north", false, true, "east"],
  ["north", true, false, "south"],
  ["north", true, true, "north"],
  ["east", false, false, "south"],
  ["east", false, true, "south"],
  ["east", true, false, "west"],
  ["east", true, true, "east"],
  ["south", false, false, "west"],
  ["south", false, true, "west"],
  ["south", true, false, "north"],
  ["south", true, true, "south"],
  ["west", false, false, "north"],
  ["west", false, true, "north"],
  ["west", true, false, "east"],
  ["west", true, true, "west"],
] as const)(
  "door %s open=%s right hinge=%s lies on %s",
  (cardinal, open, right, side) => {
    const typeId = "minecraft:wooden_door";
    const scan = new StructureScan(
      {
        size: { x: 1, y: 2, z: 1 },
        typeAt: () => typeId,
        stateAt: ({ y }) => ({
          typeId,
          states:
            y === 1
              ? {
                  upper_block_bit: true,
                  "minecraft:cardinal_direction": "unknown",
                  open_bit: false,
                  door_hinge_bit: right,
                }
              : {
                  upper_block_bit: false,
                  "minecraft:cardinal_direction": cardinal,
                  open_bit: open,
                  door_hinge_bit: right,
                },
        }),
      },
      { findFront: false, ghostLimit: 2 },
    );
    expect(scan.step(Infinity)).toBe(true);
    expect(scan.ghosts).toEqual([
      { ...block, side },
      { ...block, side, look: "doorUpper", cell: { x: 0, y: 1, z: 0 } },
    ]);
    expect(scan.front).toBeUndefined();
  },
);

function northDoor(lowerHinge: boolean, upperHinge?: boolean) {
  const typeId = "minecraft:wooden_door";
  const height = upperHinge === undefined ? 1 : 2;
  const scan = new StructureScan(
    {
      size: { x: 1, y: height, z: 1 },
      typeAt: () => typeId,
      stateAt: ({ y }) => {
        expect(y).toBeLessThan(height);
        return {
          typeId,
          states: {
            upper_block_bit: y === 1,
            "minecraft:cardinal_direction": "north",
            open_bit: true,
            door_hinge_bit: y === 0 ? lowerHinge : (upperHinge ?? false),
          },
        };
      },
    },
    { findFront: false, ghostLimit: 2 },
  );
  expect(scan.step(Infinity)).toBe(true);
  return scan.ghosts;
}

it.each([
  [false, true, "north"],
  [true, false, "south"],
] as const)(
  "uses the upper hinge for both halves when lower=%s and upper=%s",
  (lower, upper, side) => {
    expect(northDoor(lower, upper)).toEqual([
      { ...block, side },
      { ...block, side, look: "doorUpper", cell: { x: 0, y: 1, z: 0 } },
    ]);
  },
);

it("uses the lower hinge when the structure ends below the upper half", () => {
  expect(northDoor(true)).toEqual([{ ...block, side: "north" }]);
});
