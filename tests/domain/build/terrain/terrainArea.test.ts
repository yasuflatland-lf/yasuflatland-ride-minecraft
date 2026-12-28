import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { virtualEndPoint } from "../../../../src/domain/build/aim/aim";
import { cellBox, contains } from "../../../../src/domain/build/box";
import { BUILD_SPEC } from "../../../../src/domain/build/spec";
import {
  fillMarkCount,
  fitsTerrainLimit,
  terrainArea,
  terrainEditBox,
  terrainSides,
} from "../../../../src/domain/build/terrain/area";
import { readForFill } from "../../../../src/domain/build/terrain/fillable";
import { cellOf } from "../../../../src/domain/shared/cells";
import {
  NETHER_RANGE,
  OVERWORLD_RANGE,
} from "../../../helpers/buildHeightRange";
import { cell } from "../../../support/arbitraries";

describe("terrainArea", () => {
  it("keeps terrain heights in bounds for virtual endpoints and any box", async () => {
    await fc.assert(
      fc.property(
        cell,
        cell,
        cell,
        fc.integer({ min: -500, max: 500 }),
        (point, a, b, hitY) => {
          const end = virtualEndPoint(
            cellOf(point),
            {
              origin: { x: point.x - 0.5, y: hitY - 1, z: point.z },
              direction: { x: 1, y: 1, z: 0 },
            },
            BUILD_SPEC.reach,
            OVERWORLD_RANGE,
          );
          expect(end).toBeDefined();
          if (!end) return;
          const area = terrainArea(cellBox(cellOf(a), cellOf(b)), {
            from: point,
            to: end,
          });
          expect(area.max.y).toBeLessThanOrEqual(OVERWORLD_RANGE.maxY);
          expect(area.min.y).toBeGreaterThanOrEqual(OVERWORLD_RANGE.minY);
        },
      ),
    );
  });

  it("takes the footprint from the box and the heights from the taps in either order", async () => {
    await fc.assert(
      fc.property(cell, cell, cell, cell, (a, b, from, to) => {
        const box = cellBox(a, b);
        const expected = {
          min: { ...box.min, y: Math.min(from.y, to.y) },
          max: { ...box.max, y: Math.max(from.y, to.y) },
        };
        expect(terrainArea(box, { from, to })).toEqual(expected);
        expect(terrainArea(box, { from: to, to: from })).toEqual(expected);
      }),
    );
  });
});

describe("terrainEditBox", () => {
  it("excludes the floor layer and reaches the world top over the whole footprint", async () => {
    await fc.assert(
      fc.property(
        cell,
        cell,
        fc.constantFrom(OVERWORLD_RANGE, NETHER_RANGE),
        (a, b, range) => {
          const area = cellBox(a, b);
          const box = terrainEditBox("removeAbove", area, range);
          if (area.min.y >= range.maxY) {
            expect(box).toBeUndefined();
            return;
          }
          expect(box).toEqual({
            min: { x: area.min.x, y: area.min.y + 1, z: area.min.z },
            max: { x: area.max.x, y: range.maxY, z: area.max.z },
          });
          if (!box) return;
          expect(contains(box, cellOf({ x: a.x, y: area.min.y, z: a.z }))).toBe(
            false,
          );
          expect(contains(box, cellOf({ x: b.x, y: range.maxY, z: b.z }))).toBe(
            true,
          );
        },
      ),
    );
  });

  it("leaves nothing to remove only when the floor is the top layer", () => {
    const at = (y: number) =>
      terrainEditBox(
        "removeAbove",
        cellBox(cellOf({ x: 0, y, z: 0 }), cellOf({ x: 1, y, z: 1 })),
        OVERWORLD_RANGE,
      );
    expect(at(OVERWORLD_RANGE.maxY)).toBeUndefined();
    expect(at(OVERWORLD_RANGE.maxY - 1)).toEqual({
      min: { x: 0, y: OVERWORLD_RANGE.maxY, z: 0 },
      max: { x: 1, y: OVERWORLD_RANGE.maxY, z: 1 },
    });
  });
});

describe("fitsTerrainLimit", () => {
  it("accepts exactly the mark cap and rejects one layer more", () => {
    const origin = cellOf({ x: 0, y: 0, z: 0 });
    const area = cellBox(origin, cellOf({ x: 1023, y: 127, z: 1023 }));
    expect(fillMarkCount(area, 128)).toBe(0);
    expect(fillMarkCount(area, 0)).toBe(BUILD_SPEC.maxFillMarks);
    expect(fitsTerrainLimit("fillBelow", area, NETHER_RANGE)).toBe(true);
    expect(fitsTerrainLimit("fillBelow", area, { minY: -1, maxY: 127 })).toBe(
      false,
    );
  });

  it("limits only Fill below by mark count regardless of side length", () => {
    const side = fc.integer({ min: 1, max: 2000 });
    fc.assert(
      fc.property(side, side, fc.integer({ min: -64, max: 319 }), (x, z, y) => {
        const area = cellBox(cellOf({ x: 1, y, z: 1 }), cellOf({ x, y, z }));
        const count = x * z * (y - OVERWORLD_RANGE.minY + 1);
        expect(terrainSides(area)).toEqual({ x, z });
        expect(fillMarkCount(area, OVERWORLD_RANGE.minY)).toBe(count);
        expect(fitsTerrainLimit("removeAbove", area, OVERWORLD_RANGE)).toBe(
          true,
        );
        expect(fitsTerrainLimit("fillBelow", area, OVERWORLD_RANGE)).toBe(
          count <= BUILD_SPEC.maxFillMarks,
        );
      }),
    );
  });
});

it("spans the selected footprint from the given bottom through the higher tap", async () => {
  await fc.assert(
    fc.property(cell, cell, cell, cell, cell, (a, b, from, to, bottom) => {
      const footprint = cellBox(cellOf(a), cellOf(b));
      const area = terrainArea(footprint, { from, to });
      const topY = Math.max(from.y, to.y);
      const bottomY = Math.min(bottom.y, topY);
      expect(
        terrainEditBox("fillBelow", area, {
          minY: bottomY,
          maxY: OVERWORLD_RANGE.maxY,
        }),
      ).toEqual({
        min: { ...footprint.min, y: bottomY },
        max: { ...footprint.max, y: topY },
      });
    }),
  );
});

it("fills only readable air and fluids that can be edited", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(
        "minecraft:air",
        "minecraft:water",
        "minecraft:flowing_water",
        "minecraft:lava",
        "minecraft:flowing_lava",
      ),
      fc.boolean(),
      (open, editable) => {
        expect(readForFill(open, () => editable)).toBe(
          editable ? "open" : "barrier",
        );
        const unexpectedProtectionCheck = () => {
          throw new Error("Closed or unreadable cells skip protection checks");
        };
        expect(readForFill("minecraft:stone", unexpectedProtectionCheck)).toBe(
          "barrier",
        );
        expect(readForFill(undefined, unexpectedProtectionCheck)).toBe(
          "unreadable",
        );
      },
    ),
  );
});
