import * as fc from "fast-check";
import { expect, it } from "vitest";
import { AIR, blockStateOf } from "../../../../src/domain/build/blockState";
import { cellBox, sizeOf, volume } from "../../../../src/domain/build/box";
import { anchorCornerOf } from "../../../../src/domain/build/clipboard/anchorCorner";
import { worldFront } from "../../../../src/domain/build/clipboard/centered";
import {
  borrowedClipboard,
  type Clipboard,
  clipboardOf,
  isBorrowed,
  ownedStructureOf,
  pasteTarget,
} from "../../../../src/domain/build/clipboard/clipboard";
import { centeredPlacement } from "../../../../src/domain/build/clipboard/placement";
import {
  FACINGS,
  oppositeFacing,
  turnBetween,
} from "../../../../src/domain/build/rotation/facing";
import type { QuarterTurn } from "../../../../src/domain/build/rotation/quarterTurn";
import { selectionOf } from "../../../../src/domain/build/selection";
import { structureHandle } from "../../../../src/domain/build/structure/handle";
import {
  anchorCell,
  type BlockFace,
} from "../../../../src/domain/shared/blockFace";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import { structureClipboard } from "../../../support/buildClipboard";

const dimensionId = asDimensionId("minecraft:overworld");
const faces: readonly BlockFace[] = [
  "up",
  "down",
  "north",
  "south",
  "east",
  "west",
];
const face = fc.constantFrom(...faces);
// Clipboard bounds cover the full signed 32-bit range.
const int32 = fc.integer();
const anyCell = fc.record({ x: int32, y: int32, z: int32 }).map(cellOf);
const dimension = fc.integer({ min: 1, max: 32 });
const clipboard: fc.Arbitrary<Clipboard> = fc
  .record({ x: dimension, y: dimension, z: dimension })
  .map((size) =>
    structureClipboard(
      cellBox(
        cellOf({ x: 0, y: 0, z: 0 }),
        cellOf({ x: size.x - 1, y: size.y - 1, z: size.z - 1 }),
      ),
    ),
  );

it("builds the same clipboard as the copy and cut literals", async () => {
  await fc.assert(
    fc.property(
      anyCell,
      anyCell,
      fc.constantFrom(...FACINGS),
      fc.constantFrom("minecraft:stone", "minecraft:dirt"),
      fc.uuid(),
      (a, b, facing, materialId, rawHandle) => {
        const box = cellBox(a, b);
        const material = blockStateOf(materialId);
        const selection = selectionOf(dimensionId, box, material);
        const handle = structureHandle(rawHandle);
        const copied = clipboardOf({ selection, facing, handle });
        expect(isBorrowed(copied)).toBe(false);
        expect(copied).toStrictEqual({
          placement: {
            kind: "corner",
            anchor: anchorCornerOf(box, undefined, facing),
          },
          material,
          facing,
          size: sizeOf(box),
          blockCount: volume(box),
          contents: { kind: "structure", handle },
        });
      },
    ),
  );
});

it("centers a borrowed structure without taking ownership", async () => {
  expect(isBorrowed(undefined)).toBe(false);
  const side = fc.integer({ min: 1, max: 64 });
  await fc.assert(
    fc.property(
      fc.string({ minLength: 1 }).map(structureHandle),
      fc.record({ x: side, y: fc.integer({ min: 1, max: 384 }), z: side }),
      fc.constantFrom(...FACINGS),
      fc.integer(),
      (name, size, front, lift) => {
        const clip = borrowedClipboard({ name, size, front, lift });
        expect(isBorrowed(clip)).toBe(true);
        expect(ownedStructureOf(clip)).toBeUndefined();
        expect(clip).toStrictEqual({
          contents: { kind: "borrowed", handle: name },
          size,
          blockCount: size.x * size.y * size.z,
          material: AIR,
          placement: centeredPlacement(lift),
          facing: oppositeFacing(front),
        });
      },
    ),
  );
});

it("four facings give distinct turns, preserve volume and swap horizontal extents on odd turns", async () => {
  await fc.assert(
    fc.property(
      clipboard,
      fc.constantFrom(...FACINGS),
      anyCell,
      face,
      (copied, facing, block, face) => {
        const clip = { ...copied, facing };
        const original = pasteTarget(
          clip,
          { dimensionId, cell: block, face, facing: "east" },
          turnBetween(clip.facing, "east"),
        );
        const turns = new Set<number>();
        for (const facing of FACINGS) {
          const turn = turnBetween(clip.facing, facing);
          turns.add(turn);
          const target = pasteTarget(
            clip,
            { dimensionId, cell: block, face, facing },
            turn,
          );
          expect(volume(target.box)).toBe(volume(original.box));
          expect(target.anchor).toEqual(target.box.min);
          expect(target.turn).toBe(turn);
          expect(target.box.max.x - target.box.min.x + 1).toBe(
            turn % 2 ? clip.size.z : clip.size.x,
          );
          expect(target.box.max.z - target.box.min.z + 1).toBe(
            turn % 2 ? clip.size.x : clip.size.z,
          );
          expect(target.box.max.y - target.box.min.y + 1).toBe(clip.size.y);
        }
        expect(turns.size).toBe(4);
      },
    ),
  );
});

it("east-facing vertical-face targets reproduce the original positive-axis box", async () => {
  await fc.assert(
    fc.property(
      clipboard,
      anyCell,
      fc.constantFrom<BlockFace>("up", "down"),
      (clip, block, face) => {
        const { anchor, box } = pasteTarget(
          clip,
          { dimensionId, cell: block, face, facing: "east" },
          turnBetween(clip.facing, "east"),
        );
        const offsets = {
          up: { x: 0, y: 1, z: 0 },
          down: { x: 0, y: -1, z: 0 },
          north: { x: 0, y: 0, z: -1 },
          south: { x: 0, y: 0, z: 1 },
          east: { x: 1, y: 0, z: 0 },
          west: { x: -1, y: 0, z: 0 },
        };
        const offset = offsets[face];
        expect(anchor).toEqual({
          x: block.x + offset.x,
          y: block.y + offset.y,
          z: block.z + offset.z,
        });
        expect(box).toEqual(
          cellBox(
            anchor,
            cellOf({
              x: anchor.x + clip.size.x - 1,
              y: anchor.y + clip.size.y - 1,
              z: anchor.z + clip.size.z - 1,
            }),
          ),
        );
        expect({
          x: box.max.x - box.min.x + 1,
          y: box.max.y - box.min.y + 1,
          z: box.max.z - box.min.z + 1,
        }).toEqual(clip.size);
      },
    ),
  );
});

it("uses the explicit turn for the footprint independently of the facing", async () => {
  await fc.assert(
    fc.property(
      clipboard,
      anyCell,
      face,
      fc.constantFrom<QuarterTurn>(0, 1, 2, 3),
      (clip, block, face, turn) => {
        const target = pasteTarget(
          clip,
          { dimensionId, cell: block, face, facing: clip.facing },
          turn,
        );
        const near = anchorCell(block, face);
        expect(target.corner).toEqual(near);
        for (const axis of ["x", "y", "z"] as const) {
          expect(target.box.min[axis]).toBeLessThanOrEqual(near[axis]);
          expect(target.box.max[axis]).toBeGreaterThanOrEqual(near[axis]);
          expect(target.anchor[axis]).toBeGreaterThanOrEqual(
            target.box.min[axis],
          );
          expect(target.anchor[axis]).toBeLessThanOrEqual(target.box.max[axis]);
        }
        expect(target.turn).toBe(turn);
        expect(target.box.max.x - target.box.min.x + 1).toBe(
          turn % 2 ? clip.size.z : clip.size.x,
        );
        expect(target.box.max.z - target.box.min.z + 1).toBe(
          turn % 2 ? clip.size.x : clip.size.z,
        );
        expect(target.box.max.y - target.box.min.y + 1).toBe(clip.size.y);
      },
    ),
  );
});

it("marks the rotated front and tapped column only for centered targets", async () => {
  await fc.assert(
    fc.property(
      clipboard,
      anyCell,
      fc.constantFrom(...FACINGS),
      fc.constantFrom<QuarterTurn>(0, 1, 2, 3),
      (clip, block, facing, turn) => {
        const copied = { ...clip, facing };
        const centered = { ...copied, placement: centeredPlacement(2) };
        for (const face of faces) {
          expect(
            pasteTarget(
              copied,
              { dimensionId, cell: block, face, facing: copied.facing },
              turn,
            ),
          ).not.toHaveProperty("front");
          const target = pasteTarget(
            centered,
            { dimensionId, cell: block, face, facing: centered.facing },
            turn,
          );
          expect(target.front).toBe(
            worldFront(oppositeFacing(centered.facing), turn),
          );
          expect(target.corner).toEqual({
            x: block.x,
            y: target.box.min.y,
            z: block.z,
          });
        }
      },
    ),
  );
});
