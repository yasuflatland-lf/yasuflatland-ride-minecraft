import * as fc from "fast-check";
import { expect, it } from "vitest";
import { type PlayMode, toolboxChange } from "../../../src/domain/toolbox/sync";

it("grants only when eligible and removes only carried toolboxes in Creative", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom<PlayMode>(
        "survival",
        "adventure",
        "creative",
        "spectator",
      ),
      fc.boolean(),
      fc.boolean(),
      (mode, carried, atFeet) => {
        const change = toolboxChange(mode, { carried, atFeet });
        const give =
          (mode === "survival" || mode === "adventure") && !carried && !atFeet;
        const remove = mode === "creative" && carried;
        expect(change === "give").toBe(give);
        expect(change === "remove").toBe(remove);
        expect(change === "keep").toBe(!give && !remove);
      },
    ),
  );
});
