import * as fc from "fast-check";
import { expect, it } from "vitest";
import { activatesBuildMode, stepMode } from "../../../src/domain/build/mode";
import { BUILD_SPEC } from "../../../src/domain/build/spec";

it.each([
  ["idle", false],
  ["point1", true],
  ["baseHeight", true],
  ["selected", true],
  ["heightStep", true],
  ["stairAim", true],
  ["stairContents", true],
  ["terrainConfirm", true],
  ["pasteAim", true],
] as const)("activatesBuildMode(%s) returns %s", (kind, expected) => {
  expect(activatesBuildMode(kind)).toBe(expected);
});

it("leaves at the configured nonholding tick and resets the streak on holding", async () => {
  const leaveTicks = BUILD_SPEC.modeLeaveTicks;
  await fc.assert(
    fc.property(fc.nat({ max: leaveTicks - 1 }), (interruption) => {
      let mode = { active: true, streak: 0 };
      for (let tick = 0; tick < interruption; tick++) {
        mode = stepMode(mode, { holding: false });
        expect(mode.active).toBe(true);
      }
      mode = stepMode(mode, { holding: true });
      expect(mode).toEqual({ active: true, streak: 0 });
      for (let tick = 1; tick <= leaveTicks; tick++) {
        mode = stepMode(mode, { holding: false });
        expect(mode.active).toBe(tick < leaveTicks);
      }
    }),
    { examples: [[0], [leaveTicks - 1]] },
  );
});
