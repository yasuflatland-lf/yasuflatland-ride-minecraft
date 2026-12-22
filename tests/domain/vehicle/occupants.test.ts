import * as fc from "fast-check";
import { expect, it } from "vitest";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { occupantsOf } from "../../../src/domain/vehicle/occupants";

it("returns exactly the union of own and deck-seat rider IDs", async () => {
  const player = fc.nat({ max: 8 }).map((id) => asPlayerId(String(id)));
  await fc.assert(
    fc.property(
      fc.array(player),
      fc.array(fc.option(player, { nil: undefined })),
      (ownIds, deckSeatRiders) => {
        const riders = ownIds.map((id) => ({ id }));
        const expected = new Set(
          [...ownIds, ...deckSeatRiders].filter((id) => id !== undefined),
        );
        expect(occupantsOf(riders, deckSeatRiders)).toEqual(expected);
      },
    ),
  );
});
