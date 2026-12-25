import * as fc from "fast-check";
import { expect, it } from "vitest";
import { gasLanternLightCells } from "../../../src/domain/camp/gasLantern";
import { GAS_LANTERN_SPEC } from "../../../src/domain/camp/spec";
import { position } from "../../support/arbitraries";

const location = position;

it("lays no light while off and exactly one full-bright cell while lit", async () => {
  await fc.assert(
    fc.property(location, (at) => {
      expect(gasLanternLightCells(false, at)).toEqual([]);
      expect(gasLanternLightCells(true, at)).toEqual([
        {
          x: Math.floor(at.x) + 0,
          y: Math.floor(at.y + GAS_LANTERN_SPEC.lightLift),
          z: Math.floor(at.z) + 0,
          block: { level: 15 },
        },
      ]);
    }),
  );
});

it("lights its own cell on full blocks and the air above partial block tops", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: -64, max: 320 }),
      fc.integer({ min: 0, max: 9400 }),
      (n, height) => {
        const h = height / 10000;
        expect(gasLanternLightCells(true, { x: 0, y: n + h, z: 0 })[0]?.y).toBe(
          n + (h < 0.05 ? 0 : 1),
        );
      },
    ),
  );
});
