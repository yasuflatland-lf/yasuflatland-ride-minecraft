import { beforeEach, expect, it, vi } from "vitest";
import { BeachChairMenu } from "../../../src/application/resort/beachChairMenu";
import { SwitchBeachChairForm } from "../../../src/application/resort/switchBeachChairForm";
import { registerBeachChairInteraction } from "../../../src/infrastructure/resort/bedrock/handlers/beachChairInteraction";
import { BEACH_CHAIR } from "../../../src/infrastructure/resort/identifiers";
import { fakeBeachChairWorld } from "../../application/resort/fakeBeachChairWorld";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { events, system } = fakeBedrock;

const game = vi.hoisted(() => ({ choose: vi.fn(), dye: false }));
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
vi.mock("../../../src/infrastructure/shared/dyes", () => ({
  heldDye: () => (game.dye ? "red" : undefined),
}));
vi.mock("../../../src/infrastructure/shared/choiceForm", () => ({
  chooseFromFormResult: game.choose,
}));
beforeEach(() => {
  resetFakeBedrock();
  vi.restoreAllMocks();
  vi.clearAllMocks();

  fakeBedrock.tick = 10;
  game.dye = false;
});
function fixture() {
  const world = { ...fakeBeachChairWorld(), setForm: vi.fn() };
  const form = new SwitchBeachChairForm(world);
  const menu = new BeachChairMenu(form, vi.fn());
  const choose = vi.spyOn(menu, "choose");
  const unfold = vi.spyOn(form, "unfold");
  registerBeachChairInteraction(
    form,
    menu,
    (typeId) => typeId === "test:hosted",
  );
  let held: string | undefined;
  const player = {
    id: "p",
    isValid: true,
    selectedSlotIndex: 0,
    getComponent: () => ({
      container: { getItem: () => (held ? { typeId: held } : undefined) },
    }),
  };
  return {
    player,
    choose,
    unfold,
    world,
    hold: (item: string | undefined) => {
      held = item;
    },
  };
}
it("cancels and defers chair presses, ignores dyes and serializes pending forms", async () => {
  const f = fixture();
  const press = events
    .handlers("world.beforeEvents.playerInteractWithEntity")
    .at(-1);
  const ev = {
    player: f.player,
    target: { typeId: BEACH_CHAIR, id: "chair", getProperty: () => false },
    cancel: false,
  };
  let answer: (value: unknown) => void = () => {};
  game.choose.mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  game.dye = true;
  press?.(ev);
  expect(ev.cancel).toBe(false);
  game.dye = false;
  press?.(ev);
  press?.(ev);
  expect(ev.cancel).toBe(true);
  expect(system.run).toHaveBeenCalledTimes(1);
  system.run.mock.calls[0]?.[0]();
  fakeBedrock.tick++;
  press?.(ev);
  system.run.mock.calls[1]?.[0]();
  expect(game.choose).toHaveBeenCalledTimes(1);
  expect(game.choose).toHaveBeenCalledWith(
    f.player,
    "yasu_ride.beach_chair.menu.title",
    [
      { id: "lie_down", textKey: "yasu_ride.beach_chair.menu.lie_down" },
      { id: "fold", textKey: "yasu_ride.beach_chair.menu.fold" },
    ],
  );
  answer({ status: "answered", choice: "fold" });
  await vi.waitFor(() =>
    expect(f.choose).toHaveBeenCalledExactlyOnceWith("fold", {
      id: "chair",
      player: "p",
    }),
  );
});
it.each(["cancelled", "busy", "unanswered", "unavailable"])(
  "does not select an option for a %s form",
  async (status) => {
    const f = fixture();
    game.choose.mockResolvedValue({ status });
    events.handlers("world.beforeEvents.playerInteractWithEntity").at(-1)?.({
      player: f.player,
      target: { typeId: BEACH_CHAIR, id: "chair", getProperty: () => false },
    });
    system.run.mock.calls[0]?.[0]();
    await Promise.resolve();
    await Promise.resolve();
    expect(f.choose).not.toHaveBeenCalled();
  },
);
it("leaves folded presses with a registered item to tabletop hosting", () => {
  const f = fixture();
  f.hold("test:hosted");
  const ev = {
    player: f.player,
    target: { typeId: BEACH_CHAIR, id: "chair", getProperty: () => true },
    cancel: false,
  };
  events.handlers("world.beforeEvents.playerInteractWithEntity").at(-1)?.(ev);
  expect(ev.cancel).toBe(false);
  expect(system.run).not.toHaveBeenCalled();
});
it.each([undefined, "minecraft:stick", "minecraft:stone"])(
  "cancels folded presses with %s and unfolds without a menu",
  (item) => {
    const f = fixture();
    f.hold(item);
    const ev = {
      player: f.player,
      target: { typeId: BEACH_CHAIR, id: "chair", getProperty: () => true },
      cancel: false,
    };
    const press = events
      .handlers("world.beforeEvents.playerInteractWithEntity")
      .at(-1);
    press?.(ev);
    press?.(ev);
    expect(ev.cancel).toBe(true);
    expect(system.run).toHaveBeenCalledTimes(1);
    system.run.mock.calls[0]?.[0]();
    expect(f.unfold).toHaveBeenCalledExactlyOnceWith({
      id: "chair",
      player: "p",
    });
    expect(game.choose).not.toHaveBeenCalled();
  },
);
it("refuses unfolding a table with a hosted item", () => {
  const f = fixture();
  f.world.state.mockReturnValue({
    form: "table",
    occupied: false,
    somethingOnTop: true,
  });
  events.handlers("world.beforeEvents.playerInteractWithEntity").at(-1)?.({
    player: f.player,
    target: { typeId: BEACH_CHAIR, id: "chair", getProperty: () => true },
  });
  system.run.mock.calls[0]?.[0]();
  expect(f.world.setForm).not.toHaveBeenCalled();
  expect(f.world.showRefused).toHaveBeenCalledWith("p", "somethingOnTop");
});
