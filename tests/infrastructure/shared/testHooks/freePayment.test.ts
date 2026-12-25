import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { asPlayerId, type PlayerId } from "../../../../src/domain/shared/ids";
import { freeOfCharge } from "../../../../src/infrastructure/shared/testHooks/freePayment";

it("treats every player as Creative and preserves adapter state and arguments", () => {
  fc.assert(
    fc.property(
      fc.string(),
      fc.integer(),
      fc.anything(),
      fc.boolean(),
      (id, slot, state, creative) => {
        const player = asPlayerId(id);
        const calls: unknown[] = [];
        const world = {
          state,
          isCreative: vi.fn((_player: PlayerId) => creative),
          consumeItem(p: PlayerId, s: number) {
            calls.push([this.state, p, s]);
            return true;
          },
          refund(p: PlayerId, s: number) {
            calls.push([this.state, p, s]);
          },
          read() {
            return this.state;
          },
        };
        const free = freeOfCharge(world);
        expect(free.isCreative(player)).toBe(true);
        expect(world.isCreative).not.toHaveBeenCalled();
        expect(world.isCreative(player)).toBe(creative);
        expect(free.read()).toBe(state);
        expect(free.consumeItem(player, slot)).toBe(true);
        free.refund(player, slot);
        expect(calls).toEqual([
          [state, player, slot],
          [state, player, slot],
        ]);
      },
    ),
  );
});
