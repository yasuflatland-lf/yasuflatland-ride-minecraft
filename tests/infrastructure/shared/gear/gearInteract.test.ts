import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { subscribeGearInteract } from "../../../../src/infrastructure/shared/gear/gearInteract";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);

const press = fc.record({
  playerId: fc.constantFrom("p", "q"),
  nextTick: fc.boolean(),
  typeId: fc.constantFrom("chair", "table", "other"),
  cancelled: fc.boolean(),
  claimed: fc.boolean(),
  heldItem: fc.option(fc.string(), { nil: undefined }),
  slot: fc.integer({ min: 0, max: 8 }),
});

it("cancels claimed presses and defers the first snapshot per player and tick", async () => {
  await fc.assert(
    fc.property(
      fc.boolean(),
      fc.array(press, { minLength: 5, maxLength: 50 }),
      (skipCancelled, presses) => {
        resetFakeBedrock();
        const { events, system } = fakeBedrock;
        const claims = vi.fn();
        const run = vi.fn();
        subscribeGearInteract({
          typeIds: new Set(["chair", "table"]),
          skipCancelled,
          claims,
          run,
        });
        const expected = new Map<string, unknown>();
        for (const [index, p] of presses.entries()) {
          if (p.nextTick) fakeBedrock.tick++;
          const player = { id: p.playerId, selectedSlotIndex: p.slot };
          const target = { id: String(index), typeId: p.typeId };
          const ev = {
            player,
            target,
            itemStack:
              p.heldItem === undefined ? undefined : { typeId: p.heldItem },
            cancel: p.cancelled,
          };
          claims.mockClear().mockReturnValue(p.claimed);
          events.fire("world.beforeEvents.playerInteractWithEntity", ev);
          const eligible =
            p.typeId !== "other" && !(skipCancelled && p.cancelled);
          expect(claims).toHaveBeenCalledTimes(eligible ? 1 : 0);
          expect(ev.cancel).toBe(p.cancelled || (eligible && p.claimed));
          const key = [fakeBedrock.tick, p.playerId].join("/");
          if (eligible && p.claimed && !expected.has(key)) {
            expected.set(key, [
              {
                entityId: target.id,
                playerId: p.playerId,
                player,
                heldItem: p.heldItem,
                slot: p.slot,
              },
              target,
            ]);
          }
          player.selectedSlotIndex = (p.slot + 1) % 9;
          if (ev.itemStack) ev.itemStack.typeId = "changed";
        }
        expect(run).not.toHaveBeenCalled();
        expect(system.run).toHaveBeenCalledTimes(expected.size);
        for (const [callback] of system.run.mock.calls) callback();
        expect(run.mock.calls).toEqual([...expected.values()]);
      },
    ),
  );
});

it("lets the same player use two different handlers in one tick", () => {
  resetFakeBedrock();
  const { events, system } = fakeBedrock;
  const used: string[] = [];
  for (const type of ["chair", "pit"]) {
    subscribeGearInteract({
      typeIds: new Set([type]),
      run: () => used.push(type),
    });
  }
  for (const typeId of ["chair", "pit"]) {
    events.fire("world.beforeEvents.playerInteractWithEntity", {
      player: { id: "p", selectedSlotIndex: 0 },
      target: { id: typeId, typeId },
      cancel: false,
    });
  }
  for (const [callback] of system.run.mock.calls) callback();
  expect(used).toEqual(["chair", "pit"]);
});
