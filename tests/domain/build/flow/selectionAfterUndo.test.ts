import * as fc from "fast-check";
import { expect, it } from "vitest";
import { blockStateOf } from "../../../../src/domain/build/blockState";
import {
  boxWithHeight,
  cellBox,
  sameBox,
} from "../../../../src/domain/build/box";
import { selectionAfterUndo } from "../../../../src/domain/build/flow/selectionAfterUndo";
import { cornerTaps } from "../../../../src/domain/build/flow/taps";
import { planRotationAboutCenter } from "../../../../src/domain/build/rotation/rotateBox";
import { selectionOf } from "../../../../src/domain/build/selection";
import { structureHandle } from "../../../../src/domain/build/structure/handle";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import { tappedSelection } from "../../../support/buildSelection";

const dim = asDimensionId("overworld");
const other = asDimensionId("nether");
const material = blockStateOf("minecraft:stone");
// The saved coordinates cover the full signed 32-bit range.
const anyCell = fc
  .record({ x: fc.integer(), y: fc.integer(), z: fc.integer() })
  .map(cellOf);
const handle = structureHandle("undo");

it("restores cell selections only for the active confirmed box and recorded bounds", async () => {
  await fc.assert(
    fc.property(
      anyCell,
      anyCell,
      anyCell,
      anyCell,
      fc.boolean(),
      (a, b, c, d, ordered) => {
        const before = cellBox(a, b);
        const after = cellBox(c, d);
        const selection = selectionOf(dim, after, material);
        const flow = {
          kind: "selected",
          menuLevel: "root",
          ...tappedSelection(selection, after.min, after.max),
        } as const;
        const taps = ordered ? { from: a, to: b } : cornerTaps(before);
        const record = {
          dimensionId: dim,
          changes: [],
          selection: { before, beforeTaps: taps, after },
        };
        const entry = { kind: "cells", record } as const;
        expect(selectionAfterUndo(entry, flow, selection, false)).toEqual({
          restore: {
            selection: selectionOf(dim, before, material),
            taps,
          },
        });
        const sameBounds = selectionOf(dim, after, material);
        expect(
          selectionAfterUndo(entry, flow, sameBounds, false),
        ).toBeUndefined();
        const differentBox = cellBox(after.min, {
          ...after.max,
          z: after.max.z + 1,
        });
        const differentSelection = selectionOf(dim, differentBox, material);
        expect(
          selectionAfterUndo(
            entry,
            { ...flow, selection: differentSelection },
            differentSelection,
            false,
          ),
        ).toBeUndefined();
        const aiming = {
          kind: "baseHeight",
          ...tappedSelection(selection, after.min, after.max),
          baseBox: boxWithHeight(after, 1),
          liveHeight: 1,
        } as const;
        expect(
          selectionAfterUndo(entry, aiming, selection, false),
        ).toBeUndefined();
      },
    ),
  );
});

it("restarts paste aim only with a clipboard and a matching selected box and dimension", () => {
  const box = cellBox(
    cellOf({ x: 0, y: 0, z: 0 }),
    cellOf({ x: 2, y: 2, z: 2 }),
  );
  const selection = selectionOf(dim, box, material);
  const flow = {
    kind: "selected",
    menuLevel: "root",
    ...tappedSelection(selection, box.min, box.max),
  } as const;
  const entry = {
    kind: "snapshot",
    snapshot: { paste: true, dimensionId: dim, handle, box },
  } as const;
  expect(selectionAfterUndo(entry, flow, undefined, true)).toEqual({
    aimPaste: true,
  });
  expect(selectionAfterUndo(entry, flow, selection, false)).toBeUndefined();
  expect(
    selectionAfterUndo(
      entry,
      { ...flow, selection: selectionOf(other, box, material) },
      selection,
      true,
    ),
  ).toBeUndefined();
  expect(
    selectionAfterUndo(
      entry,
      { ...flow, selection: selectionOf(dim, boxWithHeight(box, 1), material) },
      selection,
      true,
    ),
  ).toBeUndefined();
});

it("restores rotation bounds and taps only while the rotated box is selected in its dimension", async () => {
  await fc.assert(
    fc.property(
      anyCell,
      anyCell,
      anyCell,
      anyCell,
      fc.boolean(),
      fc.constantFrom(dim, other),
      (a, b, c, d, keepTarget, dimensionId) => {
        const before = cellBox(a, b);
        const { target: after, union } = planRotationAboutCenter(before);
        const beforeTaps = { from: a, to: b };
        const entry = {
          kind: "snapshot",
          snapshot: {
            dimensionId: dim,
            handle,
            box: union,
            selection: { before, beforeTaps, after },
          },
        } as const;
        const box = keepTarget ? cellBox(after.min, after.max) : cellBox(c, d);
        const selection = selectionOf(dimensionId, box, material);
        const current = tappedSelection(selection, box.min, box.max);
        const expected =
          dimensionId === dim && sameBox(box, after)
            ? {
                restore: {
                  selection: selectionOf(dim, before, material),
                  taps: beforeTaps,
                },
              }
            : undefined;
        for (const flow of [
          { kind: "selected", menuLevel: "root", ...current },
          {
            kind: "baseHeight",
            ...current,
            baseBox: boxWithHeight(box, 1),
            liveHeight: 1,
          },
        ] as const) {
          expect(selectionAfterUndo(entry, flow, undefined, false)).toEqual(
            expected,
          );
        }
        expect(
          selectionAfterUndo(entry, { kind: "idle" }, undefined, false),
        ).toBeUndefined();
      },
    ),
  );
});
