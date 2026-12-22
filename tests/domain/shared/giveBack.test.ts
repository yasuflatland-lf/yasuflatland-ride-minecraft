import * as fc from "fast-check";
import { expect, it } from "vitest";
import { returnReceiver } from "../../../src/domain/shared/giveBack";
import { asPlayerId } from "../../../src/domain/shared/ids";

it("selects the optional player only for the hitter policy", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom("hitter", "atGear"),
      fc.option(fc.string().map(asPlayerId), { nil: undefined }),
      (policy, hitter) => {
        expect(returnReceiver(policy, hitter)).toBe(
          policy === "hitter" ? hitter : undefined,
        );
      },
    ),
  );
});
