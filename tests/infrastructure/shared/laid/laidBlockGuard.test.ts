import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { asDimensionId } from "../../../../src/domain/shared/ids";
import { registerLaidBlockGuard } from "../../../../src/infrastructure/shared/laid/laidBlockGuard";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

const subscribe = fakeBedrock.events.signal(
  "world.beforeEvents.playerBreakBlock",
).subscribe;

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

it("subscribes once and cancels only owned blocks without undoing cancellation", async () => {
  await fc.assert(
    fc.property(
      fc.option(fc.string(), { nil: undefined }),
      fc.boolean(),
      (owner, cancelled) => {
        subscribe.mockClear();
        const lookup = vi.fn(() => owner);
        registerLaidBlockGuard(lookup);
        expect(subscribe).toHaveBeenCalledTimes(1);
        const handler = subscribe.mock.calls[0]?.[0];
        const ev = {
          dimension: { id: "overworld" },
          block: { location: { x: 1, y: 64, z: 2 }, typeId: "test:a" },
          cancel: cancelled,
        };
        handler(ev);
        expect(lookup).toHaveBeenCalledExactlyOnceWith(
          asDimensionId(ev.dimension.id),
          ev.block.location,
          ev.block.typeId,
        );
        expect(ev.cancel).toBe(owner !== undefined || cancelled);
      },
    ),
  );
});
