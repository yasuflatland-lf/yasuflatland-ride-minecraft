import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { cellBox, contains } from "../../../src/domain/build/box";
import {
  roofPlacement,
  roofVolume,
} from "../../../src/domain/build/roof/geometry";
import {
  maxRoofHeight,
  type RoofKind,
  roofCells,
  roofCount,
} from "../../../src/domain/build/roof/roof";
import {
  cubePlacement,
  cubeVolume,
} from "../../../src/domain/build/volume/cube";
import {
  cylinderPlacement,
  cylinderVolume,
} from "../../../src/domain/build/volume/cylinder";
import {
  boundingBox,
  placementOf,
  volumeOf,
} from "../../../src/domain/build/volume/geometry";
import { fillStylesFor } from "../../../src/domain/build/volume/kind";
import {
  spherePlacement,
  sphereVolume,
} from "../../../src/domain/build/volume/sphere";
import { cellOf } from "../../../src/domain/shared/cells";

const coordinate = fc.integer({ min: -100, max: 100 });
const base = fc
  .tuple(
    fc.record({ x: coordinate, y: coordinate, z: coordinate }),
    fc.integer({ min: 1, max: 12 }),
    fc.integer({ min: 1, max: 12 }),
  )
  .map(([min, width, depth]) =>
    cellBox(
      cellOf(min),
      cellOf({
        x: min.x + width - 1,
        y: min.y,
        z: min.z + depth - 1,
      }),
    ),
  );
const height = fc.integer({ min: 1, max: 36 });
const registeredKinds = ["gable", "hip"] as const satisfies readonly RoofKind[];

describe("heighted geometry", () => {
  it.each([
    ["cube", cubeVolume, cubePlacement],
    ["cylinder", cylinderVolume, cylinderPlacement],
    ["sphere", sphereVolume, spherePlacement],
  ] as const)(
    "registers %s volume and placement geometry",
    (kind, volume, placement) => {
      expect(volumeOf(kind)).toBe(volume);
      expect(placementOf(kind)).toBe(placement);
    },
  );

  it.each([
    "gable",
    "hip",
    "cube",
    "cylinder",
    "sideCylinderX",
    "sideCylinderZ",
    "sphere",
  ] as const)("bounds %s with a filled cell on every face", async (kind) => {
    await fc.assert(
      fc.property(base, height, (base, height) => {
        const spec = { base, kind, height };
        const cells = [...placementOf(kind).cells(spec, "fill")];
        const box = boundingBox(spec);
        expect(cells.every((cell) => contains(box, cell))).toBe(true);
        for (const axis of ["x", "y", "z"] as const) {
          expect(cells.some((cell) => cell[axis] === box.min[axis])).toBe(true);
          expect(cells.some((cell) => cell[axis] === box.max[axis])).toBe(true);
        }
      }),
    );
  });

  it.each(registeredKinds)(
    "preserves %s roof cells, counts, and height caps",
    async (kind) => {
      await fc.assert(
        fc.property(base, height, coordinate, (base, height, worldTopY) => {
          const spec = { base, kind, height, style: "stepped" as const };
          const placement = placementOf(kind);
          for (const fill of fillStylesFor(kind)) {
            const hollow = fill === "hollow";
            expect([...placement.cells(spec, fill)]).toEqual([
              ...roofCells(spec, hollow),
            ]);
            expect(placement.count(spec, fill)).toBe(roofCount(spec, hollow));
          }
          expect(
            volumeOf(kind).maxHeight(base, { minY: -64, maxY: worldTopY }),
          ).toBe(maxRoofHeight(base, { minY: -64, maxY: worldTopY }));
        }),
      );
    },
  );

  it.each(["gable", "hip", "cube", "cylinder", "sphere"] as const)(
    "counts exactly the cells inside the %s footprint and height",
    async (kind) => {
      await fc.assert(
        fc.property(base, height, (base, height) => {
          const spec = { base, kind, height };
          const placement = placementOf(kind);
          const volume = volumeOf(kind);
          expect(
            volume.maxHeight(base, {
              minY: -64,
              maxY: base.min.y + height - 1,
            }),
          ).toBeGreaterThanOrEqual(1);
          expect(volume.wireframe(spec, 100).length).toBeLessThanOrEqual(100);
          const bounds = cellBox(base.min, {
            ...base.max,
            y: base.min.y + height - 1,
          });
          for (const fill of fillStylesFor(kind)) {
            const cells = [...placement.cells(spec, fill)];
            expect(placement.count(spec, fill)).toBe(cells.length);
            expect(cells.every((cell) => contains(bounds, cell))).toBe(true);
          }
        }),
      );
    },
  );

  it.each(["cylinder", "cube", "sphere"] as const)(
    "rejects non-roof %s specs in roof geometry",
    (kind) => {
      const spec = {
        base: cellBox(
          cellOf({ x: 0, y: 0, z: 0 }),
          cellOf({ x: 4, y: 0, z: 4 }),
        ),
        kind,
        height: 3,
      };
      expect(() => roofPlacement.cells(spec, "fill")).toThrow(Error);
      expect(() => roofPlacement.count(spec, "fill")).toThrow(Error);
      expect(() => roofVolume.wireframe(spec, 100)).toThrow(Error);
    },
  );

  it.each(registeredKinds)("rejects tube fill for %s", (kind) => {
    const spec = {
      base: cellBox(cellOf({ x: 0, y: 0, z: 0 }), cellOf({ x: 4, y: 0, z: 4 })),
      kind,
      height: 3,
    };
    expect(() => placementOf(kind).cells(spec, "tube")).toThrow(Error);
    expect(() => placementOf(kind).count(spec, "tube")).toThrow(Error);
  });
});
