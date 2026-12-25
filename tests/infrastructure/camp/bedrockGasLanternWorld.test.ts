import { beforeEach, expect, it, vi } from "vitest";
import { asGasLanternId } from "../../../src/domain/camp/gasLantern";
import { type Cell, cellKey, cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId } from "../../../src/domain/shared/ids";
import { SWITCH_CLICK_SOUND } from "../../../src/domain/shared/soundId";
import { BedrockGasLanternWorld } from "../../../src/infrastructure/camp/bedrock/bedrockGasLanternWorld";
import { createGasLanternLight } from "../../../src/infrastructure/camp/bedrock/gasLanternLight";
import { GAS_LANTERN_ON_TOP } from "../../../src/infrastructure/camp/bedrock/topHosts";
import {
  GAS_LANTERN_CELLS_PROPERTY,
  GAS_LANTERN_HOST_PROPERTY,
  GAS_LANTERN_LIT_PROPERTY,
  GAS_LANTERN_TYPE,
} from "../../../src/infrastructure/camp/identifiers";
import { LightClaims } from "../../../src/infrastructure/shared/laid/lightClaims";
import { campTopHosts } from "../../support/campTopHosts";
import {
  FakeDynamicProperties,
  fakeBedrock,
  resetFakeBedrock,
  withDynamicProperties,
} from "../../support/fakeBedrock";

const game = fakeBedrock.world;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());
beforeEach(() => vi.resetAllMocks());

function fixture(claims = new LightClaims()) {
  const blocks = new Map<string, string>();
  const at = (c: Cell) => blocks.get(cellKey(c)) ?? "minecraft:air";
  const dimension = {
    id: "minecraft:overworld",
    playSound: vi.fn(),
    spawnEntity: vi.fn(),
    getEntities: vi.fn(() => [entity]),
    getBlock: (c: Cell) => ({
      get typeId() {
        return at(c);
      },
      get isAir() {
        return at(c) === "minecraft:air";
      },
      setType: (id: string) => blocks.set(cellKey(c), id),
      setPermutation: (p: { typeId: string }) =>
        blocks.set(cellKey(c), p.typeId),
    }),
  };
  const properties = new Map<string, unknown>([
    [GAS_LANTERN_LIT_PROPERTY, false],
  ]);
  const saved = new FakeDynamicProperties();
  const entity = {
    id: "lantern",
    typeId: GAS_LANTERN_TYPE,
    isValid: true,
    setRotation: vi.fn(),
    triggerEvent: vi.fn(),
    remove: () => {
      entity.isValid = false;
    },
    dimension,
    location: { x: 2.5, y: 64, z: -3.5 },
    getProperty: (key: string) => properties.get(key),
    setProperty: (key: string, value: unknown) => properties.set(key, value),
    ...withDynamicProperties({}, saved),
  };
  game.getEntity.mockImplementation((id: string) =>
    id === entity.id && entity.isValid ? entity : undefined,
  );
  game.getDimension.mockImplementation((name: string) =>
    name === "overworld" ? dimension : { getEntities: () => [] },
  );
  const makeWorld = (registry = new LightClaims()) =>
    new BedrockGasLanternWorld(
      {
        occupancy: { isOccupied: () => false },
        isVehicleSpace: () => false,
        topHosts: campTopHosts(),
      },
      createGasLanternLight(registry),
    );
  const id = asGasLanternId(entity.id);
  const cell = { x: 2, y: 64, z: -4 };
  return {
    world: makeWorld(claims),
    makeWorld,
    entity,
    id,
    cell,
    at,
    blocks,
    saved,
    dimension,
  };
}

it("lays, repairs, moves, and clears light saved across a reload", () => {
  const f = fixture();
  expect(f.world.isLit(f.id)).toBe(false);
  f.world.setLit(f.id, true);
  f.world.relayLight(f.id);
  expect(f.dimension.playSound).toHaveBeenCalledExactlyOnceWith(
    SWITCH_CLICK_SOUND,
    f.entity.location,
  );
  expect(f.at(cellOf(f.cell))).toBe("minecraft:light_block_15");
  expect(JSON.parse(String(f.saved.get(GAS_LANTERN_CELLS_PROPERTY)))).toEqual([
    { ...f.cell, block: { level: 15 } },
  ]);
  f.blocks.delete(cellKey(cellOf(f.cell)));
  f.world.relayLoaded();
  expect(f.at(cellOf(f.cell))).toBe("minecraft:light_block_15");
  f.entity.location.y -= 1;
  const moved = cellOf({ ...f.cell, y: 63 });
  f.world = f.makeWorld();
  f.world.relayLoaded();
  expect(f.at(cellOf(f.cell))).toBe("minecraft:air");
  expect(f.at(moved)).toBe("minecraft:light_block_15");
  f.world.setLit(f.id, false);
  f.world.relayLight(f.id);
  expect(f.at(moved)).toBe("minecraft:air");
  expect(f.saved.get(GAS_LANTERN_CELLS_PROPERTY)).toBeUndefined();
});

it("clears a removed lantern on the loaded pass and preserves a player's replacement block", () => {
  for (const replacement of ["minecraft:light_block_15", "minecraft:stone"]) {
    const f = fixture();
    f.world.setLit(f.id, true);
    f.world.relayLoaded();
    f.blocks.set(cellKey(cellOf(f.cell)), replacement);
    f.entity.isValid = false;
    f.dimension.getEntities.mockReturnValue([]);
    f.world.relayLoaded();
    expect(f.world.isLit(f.id)).toBeUndefined();
    expect(f.at(cellOf(f.cell))).toBe(
      replacement === "minecraft:stone" ? replacement : "minecraft:air",
    );
  }
});

it("clears saved light before take-back even before the first loaded pass", () => {
  const f = fixture();
  f.world.setLit(f.id, true);
  f.world.relayLight(f.id);
  f.world = f.makeWorld();
  f.world.clearLight(f.id);
  expect(f.at(cellOf(f.cell))).toBe("minecraft:air");
  f.entity.typeId = "minecraft:pig";
  expect(f.world.isLit(f.id)).toBeUndefined();
  f.world.relayLight(f.id);
  expect(f.at(cellOf(f.cell))).toBe("minecraft:air");
});

it("reads a lantern's host marker, its loaded host area, and whether a host exists", () => {
  const f = fixture();
  expect(f.world.loadedGasLanterns()).toEqual([f.id]);
  expect(f.world.host(f.id)).toBe("");
  f.saved.set(GAS_LANTERN_HOST_PROPERTY, "camp_table:table:@1,0");
  expect(f.world.host(f.id)).toBe("camp_table:table:@1,0");
  expect(f.world.isHostAreaLoaded(f.id)).toBe(true);
  expect(f.world.hostExists(f.id)).toBe(true);
  expect(f.world.hostExists("table")).toBe(false);
  f.entity.isValid = false;
  expect(f.world.host(f.id)).toBe("");
  expect(f.world.isHostAreaLoaded(f.id)).toBe(false);
});

it("returns undefined and leaves no ground lantern when rotation fails", () => {
  const f = fixture();
  f.dimension.spawnEntity.mockReturnValue(f.entity);
  f.entity.setRotation.mockImplementation(() => {
    throw new Error("unloaded chunk");
  });
  expect(
    f.world.spawnGasLantern(asDimensionId("overworld"), f.entity.location, 90),
  ).toBeUndefined();
  expect(f.world.isLit(f.id)).toBeUndefined();
});

it("returns undefined and leaves no tabletop lantern when a host setter fails", () => {
  const f = fixture();
  f.dimension.spawnEntity.mockReturnValue(f.entity);
  f.entity.triggerEvent.mockImplementation(() => {
    throw new Error("unloaded chunk");
  });
  const host = "camp_table:table:@1,0";
  expect(
    f.world.spawnHosted(
      GAS_LANTERN_ON_TOP.id,
      asDimensionId("overworld"),
      f.entity.location,
      90,
      host,
    ),
  ).toBeUndefined();
  expect(f.saved.get(GAS_LANTERN_HOST_PROPERTY)).toBe(host);
  expect(f.world.isLit(f.id)).toBeUndefined();
});

it("shares the lantern level through the supplied claims", () => {
  const claims = new LightClaims();
  const f = fixture(claims);
  f.world.setLit(f.id, true);
  f.world.relayLight(f.id);
  const observer = { levelAt: () => undefined };
  const d = asDimensionId(f.dimension.id);
  expect(claims.brightestOther(observer, d, cellOf(f.cell))).toBe(15);
});
