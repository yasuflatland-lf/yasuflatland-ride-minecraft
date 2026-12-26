import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { HidePreview } from "../../../src/application/build/hidePreview";
import { asPlayerId } from "../../../src/domain/shared/ids";

it("hides each preview part once in the supplied order", () => {
  fc.assert(
    fc.property(
      fc.nat({ max: 100 }),
      fc.string().map(asPlayerId),
      (count, playerId) => {
        const hide = vi.fn();
        const parts = Array.from({ length: count }, (_, index) => ({
          hide: (id: string) => hide(index, id),
        }));

        new HidePreview(parts).execute(playerId);

        expect(hide.mock.calls).toEqual(
          parts.map((_, index) => [index, playerId]),
        );
      },
    ),
  );
});
