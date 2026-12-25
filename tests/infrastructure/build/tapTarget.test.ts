import { beforeEach, expect, it, vi } from "vitest";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { Debounces } from "../../../src/domain/shared/debounce";
import { asPlayerId, type PlayerId } from "../../../src/domain/shared/ids";
import { registerTapTarget } from "../../../src/infrastructure/build/bedrock/handlers/tapTarget";
import {
  SELECTION_WAND_TYPE,
  TAP_TARGET_TYPE,
} from "../../../src/infrastructure/build/identifiers";
import { nether } from "../../application/build/fakes";
import { wandFixture } from "../../application/build/fakes/pressWand";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { events } = fakeBedrock;

const onEntityHitEntity = events.signal(
  "world.afterEvents.entityHitEntity",
).subscribe;
const onPlayerInteractWithEntity = events.signal(
  "world.beforeEvents.playerInteractWithEntity",
).subscribe;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

const playerId = asPlayerId("owner");
const start = cellOf({ x: 0, y: 64, z: 0 });
const cell = cellOf({ x: 3, y: 66, z: 2 });
const target = { id: "target", typeId: TAP_TARGET_TYPE };

function setup({ ownsTarget = true, holdsWand = true, end = cell } = {}) {
  vi.clearAllMocks();
  fakeBedrock.tick = 0;
  const { repo, aim, world: blocks, feedback, press } = wandFixture();
  blocks.put(start, blockStateOf("minecraft:stone"));
  aim.target = {
    input: "touch",
    ray: {
      origin: { x: 0, y: 65, z: -2 },
      direction: { x: 0, y: 1, z: 1 },
    },
  };
  const point = (cell: typeof start) =>
    press.execute({
      playerId,
      intent: "selectPoint",
      tap: blockTapOf(nether, cell),
    });
  point(start);
  const session = repo.getOrCreate(playerId);
  const debounce = new Debounces<PlayerId>(BUILD_SPEC.pressDebounceTicks);
  const menus = {
    showContentsMenu: vi.fn(),
    showTerraceMenu: vi.fn(),
    showStairContentsMenu: vi.fn(),
    showUtilityMenu: vi.fn(),
    showStructurePicker: vi.fn(),
    showPasteMenu: vi.fn(),
  };
  registerTapTarget({
    repo,
    aim,
    pressWand: press,
    debounce,
    menus,
    targets: {
      ownerOf: (id) =>
        id === target.id
          ? {
              playerId: ownsTarget ? playerId : asPlayerId("other"),
              dimensionId: nether,
              cell: end,
            }
          : undefined,
    },
  });
  const player = {
    id: playerId,
    typeId: "minecraft:player",
    isValid: true,
    isSneaking: false,
    selectedSlotIndex: 0,
    getComponent: () => ({
      container: {
        getItem: () =>
          holdsWand ? { typeId: SELECTION_WAND_TYPE } : undefined,
      },
    }),
  };
  return {
    session,
    feedback,
    menus,
    debounce,
    fixEnd: () => point(end),
    confirmHeight: () =>
      press.execute({
        playerId,
        intent: "confirmLiveHeight",
        dimensionId: nether,
        ray: aim.target?.ray,
      }),
    hit: () =>
      onEntityHitEntity.mock.lastCall?.[0]({
        damagingEntity: player,
        hitEntity: target,
      }),
    interact: () => {
      const ev = { player, target, cancel: false };
      onPlayerInteractWithEntity.mock.lastCall?.[0](ev);
      return ev;
    },
    flush: () => {
      for (const [run] of fakeBedrock.system.run.mock.calls) run();
    },
  };
}

it("fixes the endpoint at the player's tap target cell", () => {
  const f = setup();
  f.hit();
  expect(f.session.flow).toMatchObject({
    kind: "selected",
    freshEnd: true,
    taps: { to: cell },
  });
});

it("confirms live height and opens the shape menu once across repeated hits", () => {
  const f = setup({ end: { ...cell, y: start.y } });
  f.fixEnd();
  f.hit();
  f.hit();
  expect(f.session.flow.kind).toBe("selected");
  expect(
    f.feedback.messages.filter(({ message }) => message === "endSet"),
  ).toHaveLength(0);
  expect(f.menus.showUtilityMenu).toHaveBeenCalledTimes(1);
});

it("requests one shape menu across repeated hits in selected", () => {
  const f = setup({ end: { ...cell, y: start.y } });
  f.fixEnd();
  f.confirmHeight();
  f.hit();
  f.hit();
  expect(f.menus.showUtilityMenu).toHaveBeenCalledTimes(1);
});

it.each([true, false])(
  "counts hit and interact once (hit first: %s)",
  (hitFirst) => {
    const end = { ...cell, y: start.y };
    const f = setup({ end });
    if (hitFirst) f.hit();
    expect(f.interact().cancel).toBe(true);
    if (!hitFirst) {
      expect(f.session.flow.kind).toBe("point1");
      expect(f.debounce.ready(playerId, fakeBedrock.tick)).toBe(false);
      f.hit();
    }
    f.flush();
    expect(f.session.flow).toMatchObject({
      kind: "baseHeight",
      taps: { to: end },
    });
  },
);

it.each([{ ownsTarget: false }, { holdsWand: false }])(
  "ignores ineligible presses but still cancels interaction (%j)",
  (options) => {
    const f = setup(options);
    f.hit();
    expect(f.interact().cancel).toBe(true);
    f.flush();
    expect(f.session.flow.kind).toBe("point1");
    expect(f.debounce.ready(playerId, fakeBedrock.tick)).toBe(true);
  },
);
