import { describe, expect, it } from "vitest";
import { turnedCorners } from "../../support/geometry";
import { bones, swatch, swatchUv } from "./helpers";

describe("camper model assets (ADR 0067)", () => {
  it("clears furniture and wall lining from all four wheel housings", () => {
    const interior = bones.filter(
      (b) => b.name === "body" || b.name.startsWith("seat_"),
    );
    for (const [x0, x1] of [
      [18.3, 23],
      [-23, -18.3],
    ]) {
      for (const axle of [-31.5, 31]) {
        const low = [x0, -99, axle - 10.3 - 0.3];
        const high = [x1, 18.4, axle + 10.3 + 0.3];
        for (const b of interior) {
          for (const cube of b.cubes ?? []) {
            if (
              ["black", "wood"].some((name) => {
                if (cube.uv.north) return swatch(cube, name);
                const [u, v] = swatchUv(name);
                return Object.values(cube.uv).every(
                  (face) => face.uv[0] === u && face.uv[1] === v,
                );
              })
            )
              continue;
            const corners = turnedCorners(b, cube);
            const overlaps = ([0, 1, 2] as const).every((axis) => {
              const values = corners.map((point) => point[axis]);
              return (
                Math.min(...values) < (high[axis] ?? 0) - 0.001 &&
                Math.max(...values) > (low[axis] ?? 0) + 0.001
              );
            });
            expect(overlaps, `${b.name}: ${cube.origin}`).toBe(false);
          }
        }
      }
    }
  });
});
