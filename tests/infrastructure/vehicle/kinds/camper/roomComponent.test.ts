import {
  type BlockComponentPlayerInteractEvent,
  type BlockCustomComponent,
  type Player,
  type StartupEvent,
  system,
} from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import {
  asDimensionId,
  asVehicleId,
} from "../../../../../src/domain/shared/ids";
import {
  type DockOwner,
  registerRoomComponent,
} from "../../../../../src/infrastructure/vehicle/kinds/camper/handlers/roomComponent";
import { defined } from "../../../../support/defined";
import { resetFakeBedrock } from "../../../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

beforeEach(() => vi.clearAllMocks());

const component = "yasu_ride:camper_decor";
const dimension = asDimensionId("minecraft:overworld");
const vehicleId = asVehicleId("camper");
const cell = { x: 3, y: 65, z: -4 };

function fixture(gate: "emptyHand" | "anyone") {
  const owner = vi.fn<DockOwner>(() => vehicleId);
  const handle = vi.fn();
  const registerCustomComponent =
    vi.fn<(name: string, component: BlockCustomComponent) => void>();
  if (gate === "emptyHand")
    registerRoomComponent(component, owner, "emptyHand", handle);
  else registerRoomComponent(component, owner, "anyone", handle);

  const subscribe = vi.mocked(system.beforeEvents.startup.subscribe);
  expect(subscribe).toHaveBeenCalledTimes(1);
  expect(registerCustomComponent).not.toHaveBeenCalled();
  const startup = defined(subscribe.mock.lastCall?.[0], "startup handler");
  startup({
    blockComponentRegistry: { registerCustomComponent },
  } as unknown as StartupEvent);
  expect(registerCustomComponent).toHaveBeenCalledExactlyOnceWith(component, {
    onPlayerInteract: expect.any(Function),
  });
  const interact = defined(
    registerCustomComponent.mock.lastCall?.[1].onPlayerInteract,
    "room interaction",
  );
  return {
    owner,
    handle,
    press(event: BlockComponentPlayerInteractEvent) {
      interact(event, { params: undefined });
    },
  };
}

function playerHolding(typeId?: string): Player {
  return {
    selectedSlotIndex: 0,
    getComponent: vi.fn(() => ({
      container: {
        getItem: () => (typeId === undefined ? undefined : { typeId }),
      },
    })),
  } as unknown as Player;
}

function eventFor(player?: Player): BlockComponentPlayerInteractEvent {
  return {
    dimension: { id: dimension },
    block: { location: cell },
    player,
  } as unknown as BlockComponentPlayerInteractEvent;
}

it("registers only the interaction component at startup", () => {
  const { owner, handle } = fixture("emptyHand");
  expect(owner).not.toHaveBeenCalled();
  expect(handle).not.toHaveBeenCalled();
});

it("ignores a press without a player before looking up the owner", () => {
  const { owner, handle, press } = fixture("emptyHand");
  press(eventFor());
  expect(owner).not.toHaveBeenCalled();
  expect(handle).not.toHaveBeenCalled();
});

it("ignores a press with a held item before looking up the owner", () => {
  const { owner, handle, press } = fixture("emptyHand");
  press(eventFor(playerHolding("minecraft:stone")));
  expect(owner).not.toHaveBeenCalled();
  expect(handle).not.toHaveBeenCalled();
});

it("dispatches an anyone press without a player", () => {
  const { owner, handle, press } = fixture("anyone");
  const event = eventFor();
  press(event);
  expect(owner).toHaveBeenCalledExactlyOnceWith(dimension, cell);
  expect(handle).toHaveBeenCalledExactlyOnceWith({
    vehicleId,
    cell,
    player: undefined,
    event,
  });
});

it("dispatches an anyone press without checking the held item", () => {
  const { owner, handle, press } = fixture("anyone");
  const player = playerHolding("minecraft:stone");
  const event = eventFor(player);
  press(event);
  expect(player.getComponent).not.toHaveBeenCalled();
  expect(owner).toHaveBeenCalledExactlyOnceWith(dimension, cell);
  expect(handle).toHaveBeenCalledExactlyOnceWith({
    vehicleId,
    cell,
    player,
    event,
  });
});

it.each(["emptyHand", "anyone"] as const)(
  "ignores an unowned cell with the %s gate",
  (gate) => {
    const { owner, handle, press } = fixture(gate);
    owner.mockReturnValue(undefined);
    press(eventFor(playerHolding()));
    expect(owner).toHaveBeenCalledExactlyOnceWith(dimension, cell);
    expect(handle).not.toHaveBeenCalled();
  },
);

it("passes the vehicle id, cell, player and event for an owned empty-hand press", () => {
  const { owner, handle, press } = fixture("emptyHand");
  const player = playerHolding();
  const event = eventFor(player);
  press(event);
  expect(owner).toHaveBeenCalledExactlyOnceWith(dimension, cell);
  expect(handle).toHaveBeenCalledExactlyOnceWith({
    vehicleId,
    cell,
    player,
    event,
  });
});
