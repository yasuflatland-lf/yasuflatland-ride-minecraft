import { afterEach, expect, it, vi } from "vitest";
import { PlaceChair } from "../../src/application/camp/placeChair";
import type { SpaceCheck } from "../../src/application/shared/ports/space";
import {
  parasolBaseCenter,
  parasolFootCells,
  parasolPose,
} from "../../src/domain/resort/parasolPose";
import { cellOf } from "../../src/domain/shared/cells";
import { asDimensionId } from "../../src/domain/shared/ids";
import { bootstrap } from "../../src/infrastructure/bootstrap";
import { installBuild } from "../../src/infrastructure/build/install";
import { installBuildTestHooks } from "../../src/infrastructure/build/testHooks/install";
import { CHAIR_KINDS } from "../../src/infrastructure/camp/identifiers";
import { installCamp } from "../../src/infrastructure/camp/install";
import { installCampTestHooks } from "../../src/infrastructure/camp/testHooks/install";
import { BEACH_PARASOL } from "../../src/infrastructure/resort/identifiers";
import { installResort } from "../../src/infrastructure/resort/install";
import { installResortTestHooks } from "../../src/infrastructure/resort/testHooks/install";
import { LightClaims } from "../../src/infrastructure/shared/lightClaims";
import type { SwitchTarget } from "../../src/infrastructure/shared/switchRouter";
import { TopHostRegistry } from "../../src/infrastructure/shared/tableTop/registry";
import { installToolbox } from "../../src/infrastructure/toolbox/install";
import {
  TOOLBOX_EQUIPMENT_ITEMS,
  TOOLBOX_VEHICLE_ITEMS,
} from "../../src/infrastructure/vehicle/bedrock/identifiers";
import { installVehicles } from "../../src/infrastructure/vehicle/install";
import {
  WARP_BLOCK_MENU_ENTRY,
  WARP_BLOCK_TYPE,
  WARP_TOOL_TYPE,
} from "../../src/infrastructure/warp/identifiers";
import { installWarp } from "../../src/infrastructure/warp/install";

vi.mock("@minecraft/server-ui", () => ({
  FormCancelationReason: { UserBusy: "UserBusy", UserClosed: "UserClosed" },
  ActionFormData: vi.fn(),
}));

const isFleetEntityType = vi.fn(() => false);
const vehicleHost = () => ({ status: "unknown" as const });
type CampParts = ReturnType<typeof installCamp>;
const campHookParts = {
  gear: {} as CampParts["gear"],
  tent: {} as CampParts["tent"],
  roof: {} as CampParts["roof"],
};

const game = vi.hoisted(() => {
  // Every event a feature subscribes to records its handlers under its name.
  const handlers = new Map<string, ((ev: unknown) => void)[]>();
  const events = () =>
    new Proxy(
      {},
      {
        get: (_t, name: string) => ({
          subscribe: (h: (ev: unknown) => void) => {
            handlers.set(name, [...(handlers.get(name) ?? []), h]);
          },
        }),
      },
    );
  return {
    handlers,
    getEntities: vi.fn(),
    getEntity: vi.fn(),
    getBlock: vi.fn(),
    getDynamicProperty: vi.fn(),
    world: { beforeEvents: events(), afterEvents: events() },
    system: {
      afterEvents: events(),
      beforeEvents: events(),
      run: vi.fn(),
      runInterval: vi.fn(),
    },
  };
});
vi.mock("@minecraft/server", () => ({
  Direction: { Up: "Up" },
  world: {
    ...game.world,
    getDynamicProperty: game.getDynamicProperty,
    getEntity: game.getEntity,
    getDimension: () => ({
      getBlock: game.getBlock,
      getEntities: game.getEntities,
    }),
  },
  system: game.system,
}));
vi.mock("../../src/infrastructure/vehicle/install", () => ({
  installVehicles: vi.fn(),
}));
vi.mock("../../src/infrastructure/camp/install", () => ({
  installCamp: vi.fn(),
}));
vi.mock("../../src/infrastructure/camp/testHooks/install", () => ({
  installCampTestHooks: vi.fn(),
}));
vi.mock("../../src/infrastructure/build/install", () => ({
  installBuild: vi.fn(),
}));
vi.mock("../../src/infrastructure/build/testHooks/install", () => ({
  installBuildTestHooks: vi.fn(),
}));
vi.mock("../../src/infrastructure/resort/testHooks/install", () => ({
  installResortTestHooks: vi.fn(),
}));
vi.mock("../../src/infrastructure/resort/install", () => ({
  installResort: vi.fn(() => ({ resort: true })),
}));
vi.mock("../../src/infrastructure/toolbox/install", () => ({
  installToolbox: vi.fn(),
}));
vi.mock("../../src/infrastructure/warp/install", () => ({
  installWarp: vi.fn(),
}));
afterEach(() => vi.restoreAllMocks());

it("wires space both ways through a late-bound camp reference (ADR 0129)", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const dim = asDimensionId("overworld");
  const at = cellOf({ x: 1, y: 65, z: 3 });
  const isVehicleSpace: SpaceCheck = () => true;
  const isCampSpace = vi.fn<SpaceCheck>();
  vi.mocked(installVehicles).mockImplementation((deps) => {
    expect(deps.isCampSpace(dim, at)).toBe(false);
    return { isVehicleSpace, vehicleHost, isFleetEntityType };
  });
  vi.mocked(installCamp).mockReturnValue({
    ...campHookParts,
    isCampSpace,
    switchTargets: [],
    placeHostedOnTop: () => false,
  });
  bootstrap();
  expect(installWarp).toHaveBeenCalledExactlyOnceWith();
  expect(installToolbox).toHaveBeenCalledTimes(1);
  const toolbox = vi.mocked(installToolbox).mock.lastCall?.[0];
  expect(toolbox?.entries).toEqual({
    [WARP_BLOCK_TYPE]: WARP_BLOCK_MENU_ENTRY,
  });
  const stock = toolbox?.stock;
  expect(stock?.vehicles.map((item) => item.id)).toEqual(TOOLBOX_VEHICLE_ITEMS);
  expect(stock?.building.map((item) => item.id)).toEqual([
    "yasu_build:selection_wand",
    "yasu_build:paste_rotate",
    "yasu_build:paste_place",
    "yasu_build:structure_placer",
    "yasu_build:build_undo",
    "yasu_build:spawn_glass",
  ]);
  expect(stock?.warp.map((item) => item.id)).toEqual([
    WARP_TOOL_TYPE,
    WARP_BLOCK_TYPE,
  ]);
  expect(stock?.equipment.map((item) => item.id)).toEqual(
    TOOLBOX_EQUIPMENT_ITEMS,
  );
  expect(installVehicles).toHaveBeenCalledTimes(1);
  expect(vi.mocked(installCamp).mock.lastCall?.[0].lightClaims).toBe(
    vi.mocked(installVehicles).mock.lastCall?.[0].lightClaims,
  );
  expect(installCamp).toHaveBeenCalledExactlyOnceWith({
    occupancy: expect.objectContaining({
      register: expect.any(Function),
      isOccupied: expect.any(Function),
    }),
    lightClaims: expect.any(LightClaims),
    topHosts: expect.any(TopHostRegistry),
    isVehicleSpace,
    vehicleHost,
  });
  expect(vi.mocked(installVehicles).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(installCamp).mock.invocationCallOrder[0] ?? 0,
  );
  const check = vi.mocked(installVehicles).mock.calls[0]?.[0].isCampSpace;
  for (const answer of [true, false]) {
    isCampSpace.mockReturnValue(answer);
    expect(check?.(dim, at)).toBe(answer);
    expect(isCampSpace).toHaveBeenLastCalledWith(dim, at);
  }
});

it("lets the vehicles see a registered tent, and the chair stand on its floor but not on its walls (ADR 0129, 0131)", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const actual = await vi.importActual<
    typeof import("../../src/infrastructure/camp/install")
  >("../../src/infrastructure/camp/install");
  vi.mocked(installCamp).mockImplementation(actual.installCamp);
  vi.mocked(installVehicles).mockReturnValue({
    isVehicleSpace: () => false,
    vehicleHost,
    isFleetEntityType,
  });
  game.getDynamicProperty.mockReturnValue(
    JSON.stringify([
      {
        id: "t",
        dimensionId: "minecraft:overworld",
        pose: { x: 110, y: -60, z: 46, yaw: 180 },
      },
    ]),
  );
  const cellFor = vi.spyOn(PlaceChair.prototype, "cellFor");
  bootstrap();
  const dim = asDimensionId("minecraft:overworld");
  const isCampSpace = vi
    .mocked(installVehicles)
    .mock.calls.at(-1)?.[0].isCampSpace;
  expect(isCampSpace?.(dim, cellOf({ x: 110, y: -60, z: 50 }))).toBe(true);
  expect(isCampSpace?.(dim, cellOf({ x: 110, y: -60, z: 60 }))).toBe(false);
  const chairPress = game.handlers.get("playerInteractWithBlock")?.[0];
  const press = (y: number, z: number, typeId: string) => {
    game.getBlock.mockReturnValue({ typeId });
    const ev = {
      isFirstEvent: true,
      itemStack: { typeId: CHAIR_KINDS.low_chair.itemId },
      block: { dimension: { id: dim }, location: { x: 110, y, z } },
      blockFace: "Up",
      player: { id: "p", selectedSlotIndex: 0, getRotation: () => ({ y: 0 }) },
      cancel: false,
    };
    chairPress?.(ev);
  };
  press(-61, 50, "minecraft:grass_block");
  expect(cellFor).toHaveLastReturnedWith({ x: 110, y: -61, z: 50 });
  // The front wall's middle cell.
  press(-60, 49, "yasu_ride:tent_wall");
  expect(cellFor).toHaveLastReturnedWith(undefined);
  game.getDynamicProperty.mockReset();
});

it("hands the vehicles the camp's switch targets once camp is installed", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const switchTargets = [{} as SwitchTarget];
  let before: readonly SwitchTarget[] | undefined;
  vi.mocked(installVehicles).mockImplementation((deps) => {
    before = deps.laterSwitchTargets();
    return {
      isVehicleSpace: () => false,
      vehicleHost,
      isFleetEntityType,
    };
  });
  vi.mocked(installCamp).mockReturnValue({
    ...campHookParts,
    isCampSpace: () => false,
    switchTargets,
    placeHostedOnTop: () => false,
  });
  bootstrap();
  expect(before).toEqual([]);
  const later =
    vi.mocked(installVehicles).mock.lastCall?.[0].laterSwitchTargets;
  expect(later?.()).toBe(switchTargets);
});

it("installs build last and passes both space checks", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const isVehicleSpace = vi.fn<SpaceCheck>();
  const isCampSpace = vi.fn<SpaceCheck>();
  vi.mocked(installVehicles).mockReturnValue({
    isVehicleSpace,
    vehicleHost,
    isFleetEntityType,
  });
  const camp = {
    ...campHookParts,
    isCampSpace,
    switchTargets: [],
    placeHostedOnTop: () => false,
  };
  vi.mocked(installCamp).mockReturnValue(camp);
  const build = {} as ReturnType<typeof installBuild>;
  vi.mocked(installBuild).mockReturnValueOnce(build);
  bootstrap();
  expect(installBuild).toHaveBeenCalledTimes(1);
  expect(installBuildTestHooks).toHaveBeenCalledExactlyOnceWith(build);
  expect(installResortTestHooks).toHaveBeenCalledExactlyOnceWith({
    resort: true,
  });
  expect(installCampTestHooks).toHaveBeenCalledExactlyOnceWith(camp);
  const excluded =
    vi.mocked(installBuild).mock.lastCall?.[0].isExcludedEntityType;
  expect(excluded?.("yasu_ride:camp_table")).toBe(true);
  expect(excluded?.("yasu_build:bulldozer")).toBe(true);
  isFleetEntityType.mockReturnValueOnce(true);
  expect(excluded?.("minecraft:armor_stand")).toBe(true);
  expect(excluded?.("minecraft:cow")).toBe(false);
  // A pasted Warp Block would hold no registration (docs/specs/warp.md).
  expect(
    vi.mocked(installBuild).mock.lastCall?.[0].uncopyableBlockTypes,
  ).toEqual(["yasu_build:warp_block"]);
  const occupancy = vi.mocked(installCamp).mock.lastCall?.[0].occupancy;
  expect(vi.mocked(installResort).mock.lastCall?.[0].occupancy).toBe(occupancy);
  expect(installResort).toHaveBeenCalledExactlyOnceWith({
    occupancy,
    topHosts: vi.mocked(installCamp).mock.lastCall?.[0].topHosts,
    isVehicleSpace,
    isCampSpace,
    placeHostedOnTop:
      vi.mocked(installCamp).mock.results[0]?.value.placeHostedOnTop,
  });
  expect(vi.mocked(installCamp).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(installResort).mock.invocationCallOrder[0] ?? 0,
  );
  expect(vi.mocked(installCamp).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(installBuild).mock.invocationCallOrder[0] ?? 0,
  );
  const protectedAt = vi.mocked(installBuild).mock.lastCall?.[0].isProtected;
  const dimension = asDimensionId("minecraft:overworld");
  const cell = cellOf({ x: 1, y: 2, z: 3 });
  for (const vehicle of [true, false])
    for (const camp of [true, false]) {
      isVehicleSpace.mockReturnValue(vehicle);
      isCampSpace.mockReturnValue(camp);
      expect(protectedAt?.(dimension, cell)).toBe(vehicle || camp);
      expect(isVehicleSpace).toHaveBeenLastCalledWith(dimension, cell);
      if (!vehicle)
        expect(isCampSpace).toHaveBeenLastCalledWith(dimension, cell);
    }
});

it("counts only ground camp entities, including both ends of a table", async () => {
  const actual = await vi.importActual<
    typeof import("../../src/infrastructure/camp/install")
  >("../../src/infrastructure/camp/install");
  vi.mocked(installCamp).mockImplementationOnce(actual.installCamp);
  vi.mocked(installVehicles).mockReturnValue({
    isVehicleSpace: () => false,
    vehicleHost,
    isFleetEntityType,
  });
  bootstrap();
  const occupancy = vi.mocked(installCamp).mock.lastCall?.[0].occupancy;
  const dimension = asDimensionId("overworld");
  const location = { x: 0.5, y: 2, z: 0.5 };
  const cell = cellOf(location);
  const check = (kind: string, marker: string, at = location, y = cell.y) => {
    const entity = {
      typeId: `yasu_ride:${kind}`,
      id: "gear",
      location: at,
      isValid: true,
      getRotation: () => ({ y: 0 }),
      getDynamicProperty: () => marker,
    };
    game.getEntities.mockReturnValue([entity]);
    game.getEntity.mockReturnValue(entity);
    return occupancy?.isOccupied(dimension, [cellOf({ ...cell, y })]);
  };
  for (const kind of [
    "low_chair",
    "noga_chair",
    "fire_pit",
    "roof_tent",
    "dutch_oven",
    "gas_lantern",
  ])
    expect(check(kind, "")).toBe(true);
  for (const kind of ["dutch_oven", "gas_lantern"])
    for (const marker of [
      "camp_table:t:0",
      "dining_table:t:@0,0",
      "beach_chair:b:@1,2",
    ])
      expect(check(kind, marker)).toBe(false);
  expect(check("dutch_oven", "fire_pit:p:0")).toBe(false);
  expect(check("roof_tent", "vehicle:car")).toBe(false);
  expect(check("tent", "")).toBe(false);
  expect(check("camp_table", "", { ...location, x: 1 })).toBe(true);
  expect(check("camp_table", "", { ...location, x: 0 })).toBe(true);
  expect(check("camp_table", "", { ...location, x: 2 })).toBe(false);
  for (const y of [1.0625, 1.5]) {
    for (const kind of ["low_chair", "fire_pit", "dutch_oven", "gas_lantern"]) {
      expect(check(kind, "", { ...location, y }, 1)).toBe(true);
      expect(check(kind, "", { ...location, y }, 2)).toBe(true);
    }
    for (const x of [0, 1]) {
      const table = { ...location, x, y };
      expect(check("camp_table", "", table, 1)).toBe(true);
      expect(check("camp_table", "", table, 2)).toBe(true);
    }
  }
  for (const y of [2 - 1e-6, 2, 2 + 1e-6]) {
    const chair = { ...location, y };
    expect(check("low_chair", "", chair, 1)).toBe(false);
    expect(check("low_chair", "", chair, 2)).toBe(true);
    expect(check("low_chair", "", chair, 3)).toBe(false);
  }
});

it("finds a parasol by its fractional base even when only the top of its pole reaches a cell", async () => {
  const actual = await vi.importActual<
    typeof import("../../src/infrastructure/resort/install")
  >("../../src/infrastructure/resort/install");
  vi.mocked(installResort).mockImplementationOnce(actual.installResort);
  vi.mocked(installCamp).mockReturnValue({
    ...campHookParts,
    isCampSpace: () => false,
    switchTargets: [],
    placeHostedOnTop: () => false,
  });
  vi.mocked(installVehicles).mockReturnValue({
    isVehicleSpace: () => false,
    vehicleHost,
    isFleetEntityType,
  });
  bootstrap();
  const occupancy = vi.mocked(installCamp).mock.lastCall?.[0].occupancy;
  const dimension = asDimensionId("overworld");
  const pressed = cellOf({ x: -6, y: 2, z: 3 });
  for (const yaw of [0, 90, 180, 270]) {
    const pose = parasolPose(pressed, yaw);
    const location = parasolBaseCenter(pose);
    const entity = {
      typeId: BEACH_PARASOL,
      isValid: true,
      location,
      getRotation: () => ({ y: pose.yaw }),
    };
    game.getEntities.mockImplementation(({ type, location: at, volume }) => {
      if (type !== BEACH_PARASOL) return [];
      return (["x", "y", "z"] as const).every(
        (axis) =>
          at[axis] <= location[axis] &&
          location[axis] < at[axis] + volume[axis],
      )
        ? [entity]
        : [];
    });
    for (const cell of parasolFootCells(pose)) {
      expect(occupancy?.isOccupied(dimension, [cell])).toBe(true);
      expect(
        occupancy?.isOccupied(dimension, [
          cellOf({ ...cell, y: cell.y + 2 }),
          cell,
        ]),
      ).toBe(true);
    }
    expect(
      occupancy?.isOccupied(dimension, [
        cellOf({ ...pressed, y: pressed.y + 1 }),
      ]),
    ).toBe(false);
  }
});
