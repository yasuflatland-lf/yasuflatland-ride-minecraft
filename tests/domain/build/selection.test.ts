import * as fc from "fast-check";
import { expect, it } from "vitest";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import {
  inDimension,
  selectionOf,
  withBox,
} from "../../../src/domain/build/selection";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId } from "../../../src/domain/shared/ids";
import { cellIn } from "../../support/arbitraries";
import { selectedBetween } from "../../support/buildSelection";

// Selections can contain any signed 32-bit coordinates.
const anyCell = fc.record({
  x: fc.integer(),
  y: fc.integer(),
  z: fc.integer(),
});
const dimensionId = asDimensionId("minecraft:overworld");
const material = blockStateOf("minecraft:oak_log", { pillar_axis: "x" });
const origin = cellOf({ x: 0, y: 0, z: 0 });

it("replaces the box while retaining the dimension and material", async () => {
  await fc.assert(
    fc.property(
      anyCell,
      anyCell,
      fc.string(),
      fc.string(),
      (a, b, dimension, typeId) => {
        const originalBox = cellBox(cellOf(a), cellOf(a));
        const selection = selectionOf(
          asDimensionId(dimension),
          originalBox,
          blockStateOf(typeId),
        );
        const box = cellBox(cellOf(a), cellOf(b));
        const result = withBox(selection, box);
        expect(result.box).toEqual(box);
        expect(result.dimensionId).toBe(selection.dimensionId);
        expect(result.material).toBe(selection.material);
        expect(selection.box).toEqual(originalBox);
      },
    ),
  );
});

it("uses inclusive bounds for both endpoint orders", async () => {
  // The tapped span must fit the copy volume to retain both endpoints.
  const endpoint = cellIn(12);
  await fc.assert(
    fc.property(endpoint, endpoint, (a, b) => {
      const expected = {
        dimensionId,
        material,
        box: cellBox(cellOf(a), cellOf(b)),
      };
      for (const [from, to] of [
        [a, b],
        [b, a],
      ] as const) {
        const flow = selectedBetween({
          from: cellOf(from),
          to: cellOf(to),
          dimensionId,
          material,
        });
        expect(flow.selection).toEqual(expected);
      }
    }),
  );
});

it("freezes the selection and its box corners", () => {
  const selection = selectionOf(dimensionId, cellBox(origin, origin), material);
  for (const value of [
    selection,
    selection.box,
    selection.box.min,
    selection.box.max,
  ])
    expect(Object.isFrozen(value)).toBe(true);
});

it("matches only the selected dimension", () => {
  const selection = selectionOf(dimensionId, cellBox(origin, origin), material);
  expect(inDimension(selection, dimensionId)).toBe(true);
  expect(inDimension(selection, asDimensionId("minecraft:nether"))).toBe(false);
});
