import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  tableCells,
  tableOrigin,
  tableYaw,
} from "../../../src/domain/camp/table";
import { cellOf } from "../../../src/domain/shared/cells";
import { quarterOf } from "../../../src/domain/shared/facing";

describe("camp table footprint", () => {
  it("keeps two adjacent ground cells on its long axis for any player turn", async () => {
    await fc.assert(
      fc.property(
        fc.record({ x: fc.integer(), y: fc.integer(), z: fc.integer() }),
        fc.double({ min: -1080, max: 1080, noNaN: true }),
        (clicked, turn) => {
          for (const playerYaw of [turn, 0, 90, 180, -90]) {
            const yaw = tableYaw(playerYaw);
            const alongX = Math.abs(yaw) % 180 === 0;
            expect(quarterOf(yaw) % 2 === 0).toBe(alongX);
            expect(tableCells(cellOf(clicked), yaw)).toEqual([
              clicked,
              {
                x: clicked.x + (alongX ? 1 : 0),
                y: clicked.y,
                z: clicked.z + (alongX ? 0 : 1),
              },
            ]);
          }
        },
      ),
    );
  });
});

it("places the origin midway between the two top-face centers", async () => {
  await fc.assert(
    fc.property(
      fc.record({ x: fc.integer(), y: fc.integer(), z: fc.integer() }),
      fc.integer({ min: -1080, max: 1080 }),
      (clicked, turn) => {
        const yaw = tableYaw(turn);
        const [first, second] = tableCells(cellOf(clicked), yaw);
        if (!first || !second) throw new Error("Expected two table cells");
        const origin = tableOrigin(cellOf(clicked), yaw);
        expect(origin.y).toBe(clicked.y + 1);
        for (const axis of ["x", "z"] as const)
          expect(origin[axis] - (first[axis] + 0.5)).toBe(
            second[axis] + 0.5 - origin[axis],
          );
      },
    ),
  );
});
