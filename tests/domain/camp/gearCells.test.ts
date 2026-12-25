import * as fc from "fast-check";
import { expect, it } from "vitest";
import { campGearCells } from "../../../src/domain/camp/gearCells";
import {
  tableCells,
  tableOrigin,
  tableYaw,
} from "../../../src/domain/camp/table";
import { cellOf } from "../../../src/domain/shared/cells";

const coordinate = fc.integer({ min: -10000, max: 10000 });
const location = fc.record({ x: coordinate, y: coordinate, z: coordinate });
const angle = fc.double({ min: -720, max: 720, noNaN: true });

it("recovers both raised table cells from the midpoint in either orientation", async () => {
  await fc.assert(
    fc.property(location.map(cellOf), angle, (clicked, playerYaw) => {
      const yaw = tableYaw(playerYaw);
      expect(
        campGearCells({
          kind: "table",
          location: tableOrigin(clicked, yaw),
          yaw,
        }),
      ).toEqual(tableCells(clicked, yaw).map((c) => ({ ...c, y: c.y + 1 })));
    }),
  );
});

it("uses the containing cell for each single-cell kind", async () => {
  await fc.assert(
    fc.property(location, angle, (point, yaw) => {
      const at = { x: point.x + 0.75, y: point.y + 0.1, z: point.z + 0.5 };
      for (const kind of [
        "chair",
        "fire_pit",
        "dutch_oven",
        "gas_lantern",
      ] as const)
        expect(campGearCells({ kind, location: at, yaw })).toEqual([point]);
    }),
  );
});

it("counts only the nine floor cells under a ground roof tent", async () => {
  await fc.assert(
    fc.property(location, angle, (at, yaw) => {
      const cells = campGearCells({ kind: "roof_tent", location: at, yaw });
      expect(cells).toHaveLength(9);
      for (const dx of [-1, 0, 1])
        for (const dz of [-1, 0, 1])
          expect(cells).toContainEqual({ x: at.x + dx, y: at.y, z: at.z + dz });
    }),
  );
});
