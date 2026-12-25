import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { LieOnBeachChair } from "../../../src/application/resort/lieOnBeachChair";
import { asBeachChairId } from "../../../src/domain/resort/ids";
import { BEACH_CHAIR_SPEC } from "../../../src/domain/resort/spec";
import { asPlayerId, type PlayerId } from "../../../src/domain/shared/ids";

const id = asBeachChairId("chair");
const player = asPlayerId("player");
function fixture() {
  const world = {
    state: vi.fn(() => ({
      form: "chair" as "chair" | "table",
      occupied: false,
      somethingOnTop: false,
    })),
    riderOf: vi.fn<() => PlayerId | undefined>(() => undefined),
    seat: vi.fn(() => true),
    playLounge: vi.fn(),
    placeBeside: vi.fn(),
    showRefused: vi.fn(),
  };
  return { world, action: new LieOnBeachChair(world, { warn: vi.fn() }) };
}
it("refuses table form and another rider without seating or posing", () => {
  for (const reason of ["wrongForm", "occupied"] as const) {
    const { world, action } = fixture();
    world.state.mockReturnValue({
      form: reason === "wrongForm" ? "table" : "chair",
      occupied: reason === "occupied",
      somethingOnTop: false,
    });
    if (reason === "occupied")
      world.riderOf.mockReturnValue(asPlayerId("other"));
    expect(action.execute({ id, player })).toBe(false);
    expect(world.showRefused).toHaveBeenCalledExactlyOnceWith(player, reason);
    expect(world.seat).not.toHaveBeenCalled();
    expect(world.playLounge).not.toHaveBeenCalled();
  }
});
it("places each departed rider on the first empty scan and poses only on scheduled scans", async () => {
  const period =
    BEACH_CHAIR_SPEC.poseRefreshTicks / BEACH_CHAIR_SPEC.dismountScanTicks;
  await fc.assert(
    fc.property(
      fc.boolean(),
      fc.array(fc.boolean(), {
        minLength: 2 * period + 1,
        maxLength: 8 * period,
      }),
      (seated, scans) => {
        const { world, action } = fixture();
        if (seated) {
          expect(action.execute({ id, player })).toBe(true);
          expect(world.seat).toHaveBeenCalledExactlyOnceWith(id, player);
          expect(world.playLounge).toHaveBeenCalledExactlyOnceWith(player);
          world.playLounge.mockClear();
        }
        let previous = seated;
        for (const [index, present] of scans.entries()) {
          world.riderOf.mockReturnValue(present ? player : undefined);
          action.refresh([id]);
          expect(world.placeBeside.mock.calls).toEqual(
            previous && !present ? [[id, player]] : [],
          );
          expect(world.playLounge.mock.calls).toEqual(
            present && index % period === 0 ? [[player]] : [],
          );
          world.placeBeside.mockClear();
          world.playLounge.mockClear();
          previous = present;
        }
      },
    ),
  );
});
it("does not pose after failed seating or reseat the same rider", () => {
  const { world, action } = fixture();
  world.seat.mockReturnValue(false);
  expect(action.execute({ id, player })).toBe(false);
  action.refresh([id]);
  expect(world.playLounge).not.toHaveBeenCalled();
  expect(world.placeBeside).not.toHaveBeenCalled();
  world.riderOf.mockReturnValue(player);
  expect(action.execute({ id, player })).toBe(true);
  expect(world.seat).toHaveBeenCalledTimes(1);
});
