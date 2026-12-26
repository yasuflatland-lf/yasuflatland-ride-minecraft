import * as fc from "fast-check";
import { expect, it } from "vitest";
import { boxFromSize } from "../../../../src/domain/build/box";
import {
  boxAtCorner,
  cornerCell,
  turnCorner,
} from "../../../../src/domain/build/clipboard/anchorCorner";
import {
  aimedBox,
  cornerPlacement,
  markerCell,
  snapsToGround,
} from "../../../../src/domain/build/clipboard/placement";
import type { QuarterTurn } from "../../../../src/domain/build/rotation/quarterTurn";
import {
  anchorCell,
  type BlockFace,
} from "../../../../src/domain/shared/blockFace";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId } from "../../../../src/domain/shared/ids";

const dimensionId = asDimensionId("minecraft:overworld");
const side = fc.constantFrom("min" as const, "max" as const);
const corner = fc.record({ x: side, z: side });
const extent = fc.integer({ min: 1 });
const size = fc.record({ x: extent, y: extent, z: extent });
// The saved coordinates cover the full signed 32-bit range.
const anyCell = fc
  .record({ x: fc.integer(), y: fc.integer(), z: fc.integer() })
  .map(cellOf);
const face = fc.constantFrom<BlockFace>(
  "up",
  "down",
  "north",
  "south",
  "east",
  "west",
);
const turn = fc.constantFrom<QuarterTurn>(0, 1, 2, 3);

it("preserves corner aiming for rotated sizes, anchors, faces and turns", async () => {
  await fc.assert(
    fc.property(
      size,
      corner,
      anyCell,
      face,
      turn,
      (size, anchor, block, face, turn) => {
        const placement = cornerPlacement(anchor);
        expect(
          aimedBox(
            placement,
            size,
            { dimensionId, cell: block, face, facing: "north" },
            turn,
          ),
        ).toEqual(
          boxAtCorner(anchorCell(block, face), size, turnCorner(anchor, turn)),
        );
        expect(snapsToGround(placement)).toBe(true);
      },
    ),
  );
});

it("aims at the top face when the paste spot has no face", async () => {
  await fc.assert(
    fc.property(size, corner, anyCell, turn, (size, anchor, cell, turn) => {
      const spot = { dimensionId, cell, facing: "north" as const };
      expect(aimedBox(cornerPlacement(anchor), size, spot, turn)).toEqual(
        boxAtCorner(anchorCell(cell, "up"), size, turnCorner(anchor, turn)),
      );
    }),
  );
});

it("marks the rotated anchor corner on the bottom of any box", async () => {
  await fc.assert(
    fc.property(anyCell, size, corner, turn, (min, size, anchor, turn) => {
      const box = boxFromSize(min, size);
      const marker = markerCell(cornerPlacement(anchor), box, turn);
      expect(marker).toEqual(cornerCell(box, turnCorner(anchor, turn)));
      if (!marker) throw new Error("Missing corner marker");
      expect([box.min.x, box.max.x]).toContain(marker.x);
      expect(marker.y).toBe(box.min.y);
      expect([box.min.z, box.max.z]).toContain(marker.z);
    }),
  );
});

it("freezes the placement and its own copy of the anchor", () => {
  const anchor: { x: "min" | "max"; z: "min" | "max" } = { x: "min", z: "max" };
  const placement = cornerPlacement(anchor);
  expect(Object.isFrozen(placement)).toBe(true);
  if (placement.kind !== "corner") throw new Error("Expected corner placement");
  expect(Object.isFrozen(placement.anchor)).toBe(true);
  anchor.x = "max";
  expect(placement).toEqual({ kind: "corner", anchor: { x: "min", z: "max" } });
});
