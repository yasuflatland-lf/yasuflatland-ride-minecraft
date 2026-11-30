import fc from "fast-check";
import { expect, it } from "vitest";
import { stepMode } from "../../../src/domain/build/mode";

it("leaves at the configured nonholding tick and resets the streak on holding", () => {
  const delayAndInterruption = fc
    .integer({ min: 1, max: 100 })
    .chain((leaveTicks) =>
      fc.tuple(fc.constant(leaveTicks), fc.nat({ max: leaveTicks - 1 })),
    );
  fc.assert(
    fc.property(delayAndInterruption, ([leaveTicks, interruption]) => {
      let mode = { active: true, streak: 0 };
      for (let tick = 0; tick < interruption; tick++) {
        mode = stepMode(mode, { holding: false, leaveTicks });
        expect(mode.active).toBe(true);
      }
      mode = stepMode(mode, { holding: true, leaveTicks });
      expect(mode).toEqual({ active: true, streak: 0 });
      for (let tick = 1; tick <= leaveTicks; tick++) {
        mode = stepMode(mode, { holding: false, leaveTicks });
        expect(mode.active).toBe(tick < leaveTicks);
      }
    }),
    { examples: [[[1, 0]], [[20, 19]]] },
  );
});
