import type { Entity, Player } from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { asDutchOvenId } from "../../../src/domain/camp/dutchOven";
import { asRoofTentId } from "../../../src/domain/camp/ids";
import { TENT_LAYOUT_VERSION, TENT_SPEC } from "../../../src/domain/camp/spec";
import {
  asTentId,
  flapCells,
  PITCHED_STATE,
  tentCells,
} from "../../../src/domain/camp/tent";
import { cellOf } from "../../../src/domain/shared/cells";
import { snapYaw } from "../../../src/domain/shared/facing";
import { asDimensionId } from "../../../src/domain/shared/ids";
import { BedrockRoofTentOccupantWorld } from "../../../src/infrastructure/camp/bedrock/bedrockRoofTentOccupantWorld";
import {
  CAMP_TABLE_TYPE,
  CHAIR_KINDS,
  FIRE_PIT_TYPE,
  GAS_LANTERN_TYPE,
  ROOF_TENT_ITEM,
  ROOF_TENT_STARTER_RECEIVED_PROPERTY,
  TENT_CEILING_BLOCK,
  TENT_FLAP_COMPONENT,
  TENT_FLAP_PROPERTY,
  TENT_MATTRESS_COMPONENT,
  TENT_TYPE,
  TENT_WALL_BLOCK,
  TENTS_PROPERTY,
} from "../../../src/infrastructure/camp/identifiers";
import { installCamp } from "../../../src/infrastructure/camp/install";
import {
  TEST_DUTCH_OVEN_ON_PIT_EVENT,
  TEST_DUTCH_OVEN_ON_TABLE_EVENT,
  TEST_DUTCH_OVEN_ON_TOP_EVENT,
  TEST_GAS_LANTERN_ON_TABLE_EVENT,
  TEST_GAS_LANTERN_ON_TOP_EVENT,
  TEST_ROOF_TENT_PLACE_EVENT,
  TEST_TENT_PITCH_EVENT,
} from "../../../src/infrastructure/camp/testHooks/identifiers";
import { installCampTestHooks } from "../../../src/infrastructure/camp/testHooks/install";
import { GearOccupancyRegistry } from "../../../src/infrastructure/shared/gear/gearOccupancy";
import { registerLaidBlockGuard } from "../../../src/infrastructure/shared/laid/laidBlockGuard";
import { LightClaims } from "../../../src/infrastructure/shared/laid/lightClaims";
import { TEST_PLACER } from "../../../src/infrastructure/shared/testHooks/freePayment";
import { fineSurvey } from "../../application/camp/fakeTentWorld";
import { campTopHosts } from "../../support/campTopHosts";
import { defined } from "../../support/defined";
import {
  fakeBedrock,
  fireScriptEvent,
  resetFakeBedrock,
} from "../../support/fakeBedrock";

const { events } = fakeBedrock;

const game = fakeBedrock.world;

const registrations = vi.hoisted(() => {
  const log: string[] = [];
  const handler = (name: string) =>
    vi.fn(() => {
      log.push(name);
    });
  function trace<A extends unknown[], R>(register: (...args: A) => R) {
    return vi.fn((...args: A) => {
      log.push(register.name);
      return register(...args);
    });
  }
  return { log, handler, trace };
});

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule({
    GameMode: { Creative: "creative" },
    Direction: {
      Up: "up",
      Down: "down",
      North: "north",
      East: "east",
      West: "west",
      South: "south",
    },
  }),
);
vi.mock("../../../src/infrastructure/camp/bedrock/handlers/tentHits", () => ({
  registerTentHits: registrations.handler("registerTentHits"),
}));
vi.mock(
  "../../../src/infrastructure/camp/bedrock/handlers/tentPlacement",
  () => ({
    registerTentPlacement: registrations.handler("registerTentPlacement"),
  }),
);
vi.mock(
  "../../../src/infrastructure/camp/bedrock/handlers/tentLifecycle",
  () => ({
    registerTentLifecycle: () => ({ adoptLoaded: vi.fn() }),
  }),
);
vi.mock("../../../src/infrastructure/camp/bedrock/handlers/hits", () => ({
  registerChairHits: registrations.handler("registerChairHits"),
}));
vi.mock("../../../src/infrastructure/camp/bedrock/handlers/table", () => ({
  registerTable: registrations.handler("registerTable"),
}));
vi.mock("../../../src/infrastructure/camp/bedrock/handlers/firePit", () => ({
  registerFirePit: registrations.handler("registerFirePit"),
}));
vi.mock("../../../src/infrastructure/camp/bedrock/handlers/dutchOven", () => ({
  registerDutchOven: registrations.handler("registerDutchOven"),
}));
vi.mock(
  import("../../../src/infrastructure/camp/bedrock/handlers/placement"),
  async (load) => ({
    registerChairPlacement: registrations.trace(
      (await load()).registerChairPlacement,
    ),
  }),
);
vi.mock(
  import("../../../src/infrastructure/camp/bedrock/handlers/roofTentPlacement"),
  async (load) => ({
    registerRoofTentPlacement: registrations.trace(
      (await load()).registerRoofTentPlacement,
    ),
  }),
);
vi.mock(
  import("../../../src/infrastructure/shared/laid/laidBlockGuard"),
  async (load) => ({
    registerLaidBlockGuard: registrations.trace(
      (await load()).registerLaidBlockGuard,
    ),
  }),
);
vi.mock("../../../src/infrastructure/camp/bedrock/handlers/gasLantern", () => ({
  registerGasLantern: registrations.handler("registerGasLantern"),
}));
vi.mock(
  "../../../src/infrastructure/camp/bedrock/handlers/roofTentHits",
  () => ({
    registerRoofTentHits: registrations.handler("registerRoofTentHits"),
  }),
);
vi.mock(
  "../../../src/infrastructure/camp/bedrock/handlers/roofTentLifecycle",
  () => ({
    registerRoofTentLifecycle: vi.fn(),
  }),
);

vi.mock(
  "../../../src/infrastructure/camp/bedrock/handlers/roofTentEnter",
  () => ({
    registerRoofTentEnter: registrations.handler("registerRoofTentEnter"),
  }),
);

vi.mock(
  "../../../src/infrastructure/camp/bedrock/handlers/roofTentMenu",
  () => ({ createRoofTentMenu: vi.fn(() => ({ show: vi.fn() })) }),
);

vi.mock(
  "../../../src/infrastructure/camp/bedrock/handlers/roofTentOccupantCleanup",
  () => ({
    registerRoofTentOccupantCleanup: vi.fn(),
  }),
);

function install(deps: Partial<Parameters<typeof installCamp>[0]> = {}) {
  return installCamp({
    lightClaims: new LightClaims(),
    topHosts: campTopHosts(),
    vehicleHost: () => ({ status: "unknown" }),
    occupancy: new GearOccupancyRegistry(),
    isVehicleSpace: () => false,
    ...deps,
  });
}

const dimension = { id: "minecraft:overworld" };
const POSE = {
  ...cellOf({ x: 110, y: -60, z: 46 }),
  yaw: snapYaw(180),
} as const;
const SAVED = JSON.stringify([
  {
    id: "t",
    dimensionId: dimension.id,
    pose: POSE,
    layout: TENT_LAYOUT_VERSION,
  },
]);
const wall = defined(
  tentCells(POSE, PITCHED_STATE).find((c) => c.block.type === "wall"),
  "wall",
);

vi.mock(import("../../../src/infrastructure/camp/testHooks/install"), {
  spy: true,
});

beforeEach(() => {
  resetFakeBedrock();
  fakeBedrock.tick = 42;
  vi.clearAllMocks();
  game.getDynamicProperty.mockReset();
  game.getEntity.mockReset();
  registrations.log.length = 0;
});

it("returns only feature callbacks and installs the camp hooks once", () => {
  expect(Object.keys(install()).sort()).toEqual([
    "isCampSpace",
    "placeHostedOnTop",
    "switchTargets",
  ]);
  expect(installCampTestHooks).toHaveBeenCalledTimes(1);
  expect(
    Object.keys(
      vi.mocked(installCampTestHooks).mock.calls[0]?.[0] ?? {},
    ).sort(),
  ).toEqual(["gear", "tent", "roof"].sort());
});

it.each([
  [TEST_DUTCH_OVEN_ON_TOP_EVENT, "camp_table host 0 0", "ovens"],
  [TEST_DUTCH_OVEN_ON_TABLE_EVENT, "host 0 0", "ovens"],
  [TEST_DUTCH_OVEN_ON_PIT_EVENT, "host", "ovens"],
  [TEST_GAS_LANTERN_ON_TOP_EVENT, "camp_table host 0 0", "gasLanternWorld"],
  [TEST_GAS_LANTERN_ON_TABLE_EVENT, "host 0 0", "gasLanternWorld"],
] as const)("places gear for free through %s", (event, message, key) => {
  install();
  const { gear } = defined(
    vi.mocked(installCampTestHooks).mock.calls[0]?.[0],
    "camp hook parts",
  );
  const pit = event === TEST_DUTCH_OVEN_ON_PIT_EVENT;
  const host = {
    isValid: true,
    typeId: pit ? FIRE_PIT_TYPE : CAMP_TABLE_TYPE,
    dimension: { ...dimension, getEntities: () => [] },
    location: { x: 0, y: 64, z: 0 },
    getRotation: () => ({ y: 0 }),
    getProperty: () => false,
    setProperty: vi.fn(),
  };
  game.getEntity.mockImplementation((id) => (id === "host" ? host : undefined));
  game.getDimension.mockReturnValue({ getBlock: () => ({ isAir: true }) });
  const charge = vi.spyOn(gear[key], "consumeItem");
  const spawn = pit
    ? vi
        .spyOn(gear.ovens, "spawnDutchOven")
        .mockReturnValue(asDutchOvenId("oven"))
    : vi.spyOn(gear[key], "spawnHosted").mockReturnValue("item");

  fireScriptEvent(events, event, message);
  expect(charge).not.toHaveBeenCalled();
  expect(spawn).toHaveBeenCalledTimes(1);
});

it("pitches both tents for free and assigns the roof tent to TEST_PLACER", () => {
  install();
  const { tent, roof } = defined(
    vi.mocked(installCampTestHooks).mock.calls[0]?.[0],
    "camp hook parts",
  );
  const chargeTent = vi.spyOn(tent.world, "consumeItem");
  vi.spyOn(tent.world, "typeIdAt").mockReturnValue("minecraft:stone");
  vi.spyOn(tent.world, "survey").mockImplementation((_, pose) =>
    fineSurvey(pose),
  );
  const pitch = vi.spyOn(tent.world, "pitch").mockReturnValue(asTentId("tent"));
  fireScriptEvent(events, TEST_TENT_PITCH_EVENT, "0 0 0 0");
  expect(pitch).toHaveBeenCalledTimes(1);
  expect(chargeTent).not.toHaveBeenCalled();

  const chargeRoof = vi.spyOn(roof.roofTents, "consumeItem");
  game.getDimension.mockReturnValue({
    getBlock: ({ y }: { y: number }) => ({
      isAir: y > 0,
      isLiquid: false,
      typeId: y > 0 ? "minecraft:air" : "minecraft:stone",
    }),
    getEntities: () => [],
  });
  const spawn = vi
    .spyOn(roof.roofTents, "spawn")
    .mockReturnValue(asRoofTentId("roof"));
  fireScriptEvent(events, TEST_ROOF_TENT_PLACE_EVENT, "0 0 0 0");
  expect(spawn).toHaveBeenCalledExactlyOnceWith(
    expect.anything(),
    expect.anything(),
    TEST_PLACER,
    expect.anything(),
  );
  expect(chargeRoof).not.toHaveBeenCalled();
});

it("leaves a chair placement in vehicle space unclaimed (ADR 0122)", () => {
  const isVehicleSpace = vi.fn(() => true);
  install({ isVehicleSpace });
  const event = {
    itemStack: { typeId: CHAIR_KINDS.low_chair.itemId },
    isFirstEvent: true,
    block: { dimension, location: { x: 0, y: 64, z: 0 } },
    blockFace: "up",
    cancel: false,
  };
  events.fire("world.beforeEvents.playerInteractWithBlock", event);
  expect(isVehicleSpace).toHaveBeenCalledWith(dimension.id, {
    x: 0,
    y: 65,
    z: 0,
  });
  expect(event.cancel).toBe(false);
  expect(fakeBedrock.system.run).not.toHaveBeenCalled();
});
it("registers the tent mattress component at startup (ADR 0133)", () => {
  install();
  const registerCustomComponent = vi.fn();
  events.fire("system.beforeEvents.startup", {
    blockComponentRegistry: { registerCustomComponent },
  });
  expect(registerCustomComponent).toHaveBeenCalledWith(
    TENT_MATTRESS_COMPONENT,
    { onPlayerInteract: expect.any(Function) },
  );
});

it("gives the roof tent starter on join and marks the roof tent receipt", () => {
  const addItem = vi.fn();
  const player = {
    id: "p",
    typeId: "minecraft:player",
    isValid: true,
    getGameMode: () => "survival",
    getDynamicProperty: vi.fn(),
    setDynamicProperty: vi.fn(),
    getComponent: () => ({ container: { addItem } }),
  };
  game.getEntity.mockImplementation((id) =>
    id === player.id ? player : undefined,
  );
  install();
  events.fire("world.afterEvents.playerSpawn", {
    initialSpawn: true,
    player,
  });
  expect(addItem).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ typeId: ROOF_TENT_ITEM, amount: 1 }),
  );
  expect(player.setDynamicProperty).toHaveBeenCalledExactlyOnceWith(
    ROOF_TENT_STARTER_RECEIVED_PROPERTY,
    true,
  );
});

it("claims no camp space for any dimension and integer cell without a tent (ADR 0129)", async () => {
  const { isCampSpace } = install();
  await fc.assert(
    fc.property(
      fc.string(),
      fc.record({ x: fc.integer(), y: fc.integer(), z: fc.integer() }),
      (dim, at) => {
        expect(isCampSpace(asDimensionId(dim), cellOf(at))).toBe(false);
      },
    ),
  );
});

it("claims each registered tent's footprint as camp space (ADR 0131)", () => {
  game.getDynamicProperty.mockReturnValue(SAVED);
  const { isCampSpace } = install();
  const here = asDimensionId("minecraft:overworld");
  expect(isCampSpace(here, cellOf({ x: 110, y: -60, z: 50 }))).toBe(true);
  expect(isCampSpace(here, cellOf({ x: 110, y: -60, z: 58 }))).toBe(false);
  expect(
    isCampSpace(
      asDimensionId("minecraft:nether"),
      cellOf({ x: 110, y: -60, z: 50 }),
    ),
  ).toBe(false);
  expect(game.getDynamicProperty).toHaveBeenCalledWith(TENTS_PROPERTY);
});

it("protects a saved tent wall and leaves a replacement block breakable (ADR 0131)", () => {
  game.getDynamicProperty.mockReturnValue(SAVED);
  install();
  for (const [typeId, protectedBlock] of [
    [TENT_WALL_BLOCK, true],
    ["minecraft:stone", false],
  ] as const) {
    const event = {
      dimension,
      block: { location: wall, typeId },
      cancel: false,
    };
    events.fire("world.beforeEvents.playerBreakBlock", event);
    expect(event.cancel).toBe(protectedBlock);
  }
});

it("opens the tapped front flap on the next tick while preserving the saved left flap (ADR 0132)", () => {
  game.getDynamicProperty.mockReturnValue(SAVED);
  const tent = {
    id: "t",
    typeId: TENT_TYPE,
    isValid: true,
    dimension: { ...dimension, getBlock: () => undefined },
    getDynamicProperty: vi.fn(),
    setDynamicProperty: vi.fn(),
    getProperty: (name: string) => (name === TENT_FLAP_PROPERTY.left ? 1 : 0),
    setProperty: vi.fn(),
  };
  game.getEntity.mockImplementation((id) => (id === "t" ? tent : undefined));
  install();
  const front = defined(flapCells(POSE, "front")[0], "front flap");
  events.fire("system.beforeEvents.startup", {
    blockComponentRegistry: {
      registerCustomComponent: (
        id: string,
        component: { onPlayerInteract: (event: unknown) => void },
      ) => {
        if (id === TENT_FLAP_COMPONENT)
          component.onPlayerInteract({ dimension, block: { location: front } });
      },
    },
  });
  for (const [callback] of fakeBedrock.system.runInterval.mock.calls)
    callback(undefined);
  expect(tent.setProperty).toHaveBeenCalledWith(
    TENT_FLAP_PROPERTY.front,
    1 / TENT_SPEC.flapSwingTicks,
  );
  expect(tent.setProperty).toHaveBeenCalledWith(TENT_FLAP_PROPERTY.left, 1);
});

it("offers the tent switch in both rooms and the Gas Lantern switch on its entity", () => {
  game.getDynamicProperty.mockReturnValue(SAVED);
  game.getEntity.mockImplementation((id) =>
    id === "t" ? { isValid: true, typeId: TENT_TYPE } : undefined,
  );
  const { switchTargets } = install();
  const playerAt = (x: number, z: number) =>
    ({
      isValid: true,
      dimension,
      location: { x, y: -60, z },
      getComponent: () => undefined,
    }) as unknown as Player;
  for (const [x, z, inside] of [
    [110.5, 52.5, true],
    [110.5, 47.5, true],
    [113.5, 47.5, false],
  ] as const) {
    expect(
      switchTargets.map((target) => target.claimsItemUse(playerAt(x, z))),
    ).toEqual([inside, false]);
  }
  expect(
    switchTargets.map((target) =>
      target.claimsEntityPress(playerAt(110.5, 52.5), {
        typeId: GAS_LANTERN_TYPE,
      } as Entity),
    ),
  ).toEqual([false, true]);
});

it("leaves a roof tent press on an unknown vehicle host unclaimed", () => {
  const vehicleHost = vi.fn(() => ({ status: "unknown" as const }));
  install({ vehicleHost });
  const event = {
    itemStack: { typeId: ROOF_TENT_ITEM },
    target: { id: "host" },
    cancel: false,
  };
  events.fire("world.beforeEvents.playerInteractWithEntity", event);
  expect(vehicleHost).toHaveBeenCalledWith("host");
  expect(event.cancel).toBe(false);
  expect(fakeBedrock.system.run).not.toHaveBeenCalled();
});
it("cancels a break claimed by the roof tent ceiling guard", () => {
  const tent = vi
    .spyOn(BedrockRoofTentOccupantWorld.prototype, "ceilingOwner")
    .mockImplementation((_dim, _cell, typeId) =>
      typeId === TENT_CEILING_BLOCK ? "roof" : undefined,
    );
  try {
    install();
    const event = {
      dimension,
      block: { location: { x: 0, y: 4, z: 0 }, typeId: TENT_CEILING_BLOCK },
      cancel: false,
    };
    events.fire("world.beforeEvents.playerBreakBlock", event);
    expect(event.cancel).toBe(true);
  } finally {
    tent.mockRestore();
  }
});

it("preserves precedence for competing camp interactions, hits and breaks", () => {
  game.getDynamicProperty.mockReturnValue(SAVED);
  const logGuard = (owner: Parameters<typeof registerLaidBlockGuard>[0]) => {
    registrations.log.push(
      owner(asDimensionId(dimension.id), wall, TENT_WALL_BLOCK) === "t"
        ? "tentGuard"
        : "ceilingGuard",
    );
  };
  vi.mocked(registerLaidBlockGuard)
    .mockImplementationOnce(logGuard)
    .mockImplementationOnce(logGuard);
  install();

  // An earlier handler can claim the interaction or cancel the break before the next handler runs.
  const expected = {
    playerInteractWithBlock: [
      "registerChairPlacement",
      "registerTable",
      "registerDutchOven",
      "registerFirePit",
      "registerGasLantern",
      "registerRoofTentPlacement",
      "registerTentPlacement",
    ],
    playerInteractWithEntity: [
      "registerDutchOven",
      "registerFirePit",
      "registerGasLantern",
      "registerRoofTentEnter",
      "registerRoofTentPlacement",
    ],
    entityHitEntity: [
      "registerChairHits",
      "registerTable",
      "registerDutchOven",
      "registerFirePit",
      "registerGasLantern",
      "registerRoofTentHits",
      "registerTentHits",
    ],
    playerBreakBlock: ["registerTentHits", "tentGuard", "ceilingGuard"],
  };
  for (const [signal, handlers] of Object.entries(expected)) {
    expect(
      registrations.log.filter((name) => handlers.includes(name)),
      signal,
    ).toEqual(handlers);
  }
});
