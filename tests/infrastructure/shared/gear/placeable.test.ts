import { beforeEach, expect, it, vi } from "vitest";
import { subscribeItemOnBlock } from "../../../../src/infrastructure/shared/gear/placeable";
import { fakeBedrock, resetFakeBedrock } from "../../../support/fakeBedrock";

const onPlayerInteractWithBlock = fakeBedrock.events.signal(
  "world.beforeEvents.playerInteractWithBlock",
).subscribe;
const { system } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule({
    Direction: { Up: "Up", North: "North" },
  }),
);

beforeEach(() => {
  resetFakeBedrock();
  vi.clearAllMocks();
});

function event(player = "alice") {
  return {
    player: {
      id: player,
      selectedSlotIndex: 3,
      getRotation: () => ({ y: 45 }),
    },
    isFirstEvent: true,
    itemStack: { typeId: "test:gear" },
    blockFace: "North",
    block: { dimension: { id: "nether" }, location: { x: 1, y: 2, z: 3 } },
    cancel: false,
  };
}

const kindOf = (item: string) => (item === "test:gear" ? 0 : undefined);

it("leaves unhandled presses alone and allows a later accepted press in the same tick", () => {
  const accept = vi.fn(() => false);
  subscribeItemOnBlock({ kindOf, accept, place: vi.fn() });
  const press = onPlayerInteractWithBlock.mock.calls[0]?.[0];
  for (const over of [
    { isFirstEvent: false },
    { itemStack: undefined },
    { itemStack: { typeId: "test:unrelated" } },
  ]) {
    const ev = { ...event(), ...over };
    press(ev);
    expect(ev.cancel).toBe(false);
  }
  expect(accept).not.toHaveBeenCalled();
  const ev = event();
  press(ev);
  expect(accept).toHaveBeenCalledExactlyOnceWith(
    "nether",
    { x: 1, y: 2, z: 3 },
    "north",
  );
  expect(ev.cancel).toBe(false);
  expect(system.run).not.toHaveBeenCalled();
  accept.mockReturnValue(true);
  ev.blockFace = "Up";
  press(ev);
  expect(accept).toHaveBeenLastCalledWith("nether", { x: 1, y: 2, z: 3 }, "up");
  expect(ev.cancel).toBe(true);
  expect(system.run).toHaveBeenCalledOnce();
});

it("cancels duplicates and defers one snapshot per player per tick", () => {
  const place = vi.fn();
  subscribeItemOnBlock({ kindOf, place });
  const press = onPlayerInteractWithBlock.mock.calls[0]?.[0];
  const ev = event();
  press(ev);
  const duplicate = event();
  press(duplicate);
  expect(duplicate.cancel).toBe(true);
  expect(system.run).toHaveBeenCalledOnce();
  press(event("bob"));
  fakeBedrock.tick++;
  press(event());
  expect(system.run).toHaveBeenCalledTimes(3);
  expect(place).not.toHaveBeenCalled();

  ev.block.location.x = 99;
  ev.player.selectedSlotIndex = 8;
  ev.player.getRotation = () => ({ y: 90 });
  system.run.mock.calls[0]?.[0]();
  expect(place).toHaveBeenCalledExactlyOnceWith({
    kind: 0,
    player: "alice",
    dimension: "nether",
    block: { x: 1, y: 2, z: 3 },
    face: "north",
    yaw: 45,
    slot: 3,
  });
});
