import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { HitGasLantern } from "../../../src/application/camp/hitGasLantern";
import {
  decodeCampHost,
  gasLanternHostedKind,
} from "../../../src/application/camp/hostedKind";
import { PlaceGasLantern } from "../../../src/application/camp/placeGasLantern";
import { PlaceItemOnTop } from "../../../src/application/camp/placeItemOnTop";
import type { GasLanternWorld } from "../../../src/application/camp/ports/gasLantern";
import { SwitchGasLantern } from "../../../src/application/camp/switchGasLantern";
import { HostedItemsGuard } from "../../../src/application/shared/hostedItemsGuard";
import { asGasLanternId } from "../../../src/domain/camp/gasLantern";
import {
  DUTCH_OVEN_FOOTPRINT_PX,
  GAS_LANTERN_FOOTPRINT_PX,
  GAS_LANTERN_SPEC,
  TABLE_TOP_HALF_PX,
  TABLE_TOP_LIMIT,
} from "../../../src/domain/camp/spec";
import { asTableId } from "../../../src/domain/camp/table";
import { cellOf } from "../../../src/domain/shared/cells";
import { snapYaw } from "../../../src/domain/shared/facing";
import { encodeHost } from "../../../src/domain/shared/hosted";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import type { TopItem } from "../../../src/domain/shared/tableTop";
import { GAS_LANTERN_ON_TOP } from "../../../src/infrastructure/camp/bedrock/topHosts";
import { placeOnCampTable } from "./onTable";

const player = asPlayerId("player");
const dimension = asDimensionId("overworld");
const cmd = {
  player,
  dimension,
  block: cellOf({ x: 4, y: 60, z: 5 }),
  yaw: 0,
  slot: 1,
};
function fixture(failSpawn = false) {
  const world = {
    isAir: vi.fn<GasLanternWorld["isAir"]>(() => true),
    occupancy: { isOccupied: vi.fn(() => false) },
    isOwnBlock: () => false,
    isVehicleSpace: () => false,
    hasGasLanternNear: vi.fn(() => false),
    isCreative: vi.fn(() => false),
    consumeItem: vi.fn(() => true),
    refund: vi.fn(),
    spawnGasLantern: vi.fn(() =>
      failSpawn ? undefined : asGasLanternId("lantern"),
    ),
    isLit: vi.fn<GasLanternWorld["isLit"]>(() => false),
    setLit: vi.fn(),
    relayLight: vi.fn(),
    clearLight: vi.fn(),
    itemReturnOf: vi.fn((item: string) => ({
      item,
      dimension: asDimensionId("overworld"),
      at: { x: 0, y: 0, z: 0 },
    })),
    returnItem: vi.fn(),
    removeGasLantern: vi.fn(),
    showHitsLeft: vi.fn(),
    topHost: () => ({ dimension, at: { x: 10.5, y: 64, z: 20.5 }, yaw: 90 }),
    itemsOnTop: vi.fn((): readonly TopItem[] => []),
    spawnHosted: vi.fn<GasLanternWorld["spawnHosted"]>(() =>
      failSpawn ? undefined : "lantern",
    ),
    loadedGasLanterns: vi.fn<GasLanternWorld["loadedGasLanterns"]>(() => []),
    host: vi.fn<GasLanternWorld["host"]>(() => ""),
    isHostAreaLoaded: vi.fn<GasLanternWorld["isHostAreaLoaded"]>(() => true),
    hostExists: vi.fn<GasLanternWorld["hostExists"]>(() => false),
  } satisfies GasLanternWorld;
  return {
    actions: {
      place: new PlaceGasLantern(world),
      onTop: new PlaceItemOnTop(world, GAS_LANTERN_ON_TOP),
      switchLantern: new SwitchGasLantern(world),
      hit: new HitGasLantern(world),
    },
    world,
  };
}

it("needs one clear cell above the pressed block, but no second cell", () => {
  for (const blockedY of [61, 62]) {
    const { actions, world } = fixture();
    world.isAir.mockImplementation((_d, at) => at.y !== blockedY);
    expect(actions.place.execute(cmd)).toBe(blockedY === 62);
    expect(world.spawnGasLantern).toHaveBeenCalledTimes(
      blockedY === 62 ? 1 : 0,
    );
    expect(world.consumeItem).toHaveBeenCalledTimes(blockedY === 62 ? 1 : 0);
  }
});

it("asks only about nearby Gas Lanterns before consuming an item", () => {
  for (const nearType of ["gas_lantern", "fire_pit"]) {
    const { actions, world } = fixture();
    world.hasGasLanternNear.mockReturnValue(nearType === "gas_lantern");
    expect(actions.place.execute(cmd)).toBe(nearType !== "gas_lantern");
    expect(world.hasGasLanternNear).toHaveBeenCalledWith(dimension, {
      x: 4.5,
      y: 61,
      z: 5.5,
    });
    expect(world.consumeItem).toHaveBeenCalledTimes(
      nearType === "gas_lantern" ? 0 : 1,
    );
  }
});

it("spawns above the pressed block with yaw snapped to quarter turns", async () => {
  await fc.assert(
    fc.property(fc.double({ min: -360, max: 360, noNaN: true }), (yaw) => {
      const { actions, world } = fixture();
      expect(actions.place.execute({ ...cmd, yaw })).toBe(true);
      expect(world.spawnGasLantern).toHaveBeenCalledExactlyOnceWith(
        dimension,
        { x: 4.5, y: 61, z: 5.5 },
        snapYaw(yaw),
      );
    }),
  );
});

it("switches and relays only after the lantern's shared cooldown sits idle", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 1, max: 9 }), (spacing) => {
      const { actions, world } = fixture();
      const id = asGasLanternId("lantern");
      let lit = false;
      world.isLit.mockImplementation(() => lit);
      world.setLit.mockImplementation((_id, on) => {
        lit = on;
      });
      for (let tick = 0; tick <= 40; tick += spacing)
        expect(actions.switchLantern.execute(id, tick)).toBe(tick === 0);
      expect(lit).toBe(true);
      expect(world.relayLight).toHaveBeenCalledExactlyOnceWith(id, true);
      expect(actions.switchLantern.execute(id, 50)).toBe(true);
      expect(lit).toBe(false);
      expect(world.relayLight).toHaveBeenCalledTimes(2);
    }),
  );
});

it("keeps cooldowns separate and records no use for a gone lantern", () => {
  const { actions, world } = fixture();
  const first = asGasLanternId("first");
  const second = asGasLanternId("second");
  world.isLit.mockReturnValueOnce(undefined);
  expect(actions.switchLantern.execute(first, 0)).toBe(false);
  expect(world.setLit).not.toHaveBeenCalled();
  expect(actions.switchLantern.execute(first, 1)).toBe(true);
  expect(actions.switchLantern.execute(second, 1)).toBe(true);
  expect(actions.switchLantern.execute(first, 2)).toBe(false);
  expect(world.setLit.mock.calls).toEqual([
    [first, true],
    [second, true],
  ]);
  expect(world.relayLight.mock.calls).toEqual([
    [first, true],
    [second, true],
  ]);
});

it.each([player, undefined])(
  "clears a lit lantern's light before removing it and dropping its item (player %s)",
  (hitter) => {
    const { actions, world } = fixture();
    const id = asGasLanternId("lit");
    actions.switchLantern.execute(id, 0);
    expect(actions.hit.execute(id, hitter, 1)).toBe(false);
    expect(actions.hit.execute(id, hitter, 2)).toBe(false);
    expect(world.clearLight).not.toHaveBeenCalled();
    expect(actions.hit.execute(id, hitter, 3)).toBe(true);
    expect(world.showHitsLeft.mock.calls).toEqual(
      hitter === undefined
        ? []
        : [
            [hitter, 2],
            [hitter, 1],
          ],
    );
    expect(world.itemReturnOf).toHaveBeenCalledExactlyOnceWith(id);
    expect(world.returnItem).toHaveBeenCalledOnce();
    expect(world.removeGasLantern).toHaveBeenCalledExactlyOnceWith(id);
    expect(world.clearLight).toHaveBeenCalledExactlyOnceWith(id);
    expect(world.clearLight).toHaveBeenCalledBefore(world.removeGasLantern);
    expect(world.removeGasLantern).toHaveBeenCalledBefore(world.returnItem);
  },
);

const tableCmd = { player, table: asTableId("table"), slot: 4 };

it("stands on a table with the lantern's footprint, the table's yaw, and a marker naming the table", () => {
  const { actions, world } = fixture();
  vi.mocked(world.occupancy.isOccupied).mockReturnValue(true);
  const far = TABLE_TOP_HALF_PX.halfX + 10;
  expect(
    placeOnCampTable(actions.onTop, { ...tableCmd, aim: { x: far, z: 0 } }),
  ).toBe("placed");
  const [kind, dim, , yaw, host] = world.spawnHosted.mock.calls[0] ?? [];
  expect([kind, dim, yaw]).toEqual(["gas_lantern", dimension, 90]);
  expect(decodeCampHost(String(host))).toEqual({
    kind: "top",
    hostType: "camp_table",
    id: asTableId("table"),
    at: { x: TABLE_TOP_HALF_PX.halfX - GAS_LANTERN_FOOTPRINT_PX.halfX, z: 0 },
  });
  expect(world.consumeItem).toHaveBeenCalledExactlyOnceWith(player, 4);
  expect(world.spawnGasLantern).not.toHaveBeenCalled();
});

it("keeps the table's cell and the cell above the top clear for the lantern and its light", () => {
  for (const blockedY of [64, 65, 66]) {
    const { actions, world } = fixture();
    world.isAir.mockImplementation((_d, at) => at.y !== blockedY);
    const placed = blockedY - 64 >= GAS_LANTERN_SPEC.tableClearance;
    expect(placeOnCampTable(actions.onTop, tableCmd)).toBe(
      placed ? "placed" : "refused",
    );
    expect(world.consumeItem).toHaveBeenCalledTimes(placed ? 1 : 0);
  }
});

it("shares the limit of 4 with ovens and consumes nothing when the top is full", async () => {
  await fc.assert(
    fc.property(
      fc.array(
        fc.constantFrom(DUTCH_OVEN_FOOTPRINT_PX, GAS_LANTERN_FOOTPRINT_PX),
        {
          maxLength: TABLE_TOP_LIMIT + 1,
        },
      ),
      (footprints) => {
        const { actions, world } = fixture();
        world.itemsOnTop.mockReturnValue(
          footprints.map((footprint) => ({
            at: { x: -9.25, z: 0 },
            footprint,
          })),
        );
        const full = footprints.length >= TABLE_TOP_LIMIT;
        expect(
          placeOnCampTable(actions.onTop, {
            ...tableCmd,
            aim: { x: 15, z: 0 },
          }),
        ).toBe(full ? "full" : "placed");
        expect(world.consumeItem).toHaveBeenCalledTimes(full ? 0 : 1);
        expect(world.spawnHosted).toHaveBeenCalledTimes(full ? 0 : 1);
      },
    ),
  );
});

it("consumes nothing when the lantern would overlap an oven", () => {
  const { actions, world } = fixture();
  world.itemsOnTop.mockReturnValue([
    { at: { x: 2, z: 1 }, footprint: DUTCH_OVEN_FOOTPRINT_PX },
  ]);
  expect(
    placeOnCampTable(actions.onTop, { ...tableCmd, aim: { x: 0, z: 0 } }),
  ).toBe("overlap");
  expect(world.consumeItem).not.toHaveBeenCalled();
  expect(world.spawnHosted).not.toHaveBeenCalled();
});

const marker = fc.oneof(
  fc.constantFrom("", "not a marker", "fire_pit:pit:0", "camp_table:table:0"),
  fc
    .record({
      x: fc.integer({ min: -9, max: 9 }),
      z: fc.integer({ min: -1, max: 1 }),
    })
    .map(({ x, z }) => `camp_table:table:@${x},${z}`),
);

it("keeps ground lanterns and removes each hosted one whose host is gone, light first and with no drop", async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.tuple(marker, fc.boolean()), { maxLength: 6 }),
      (lanterns) => {
        const { world } = fixture();
        const ids = lanterns.map((_, i) => asGasLanternId(`lantern${i}`));
        const markerOf = (id: string) =>
          lanterns[ids.indexOf(asGasLanternId(id))]?.[0] ?? "";
        world.loadedGasLanterns.mockReturnValue(ids);
        world.host.mockImplementation(markerOf);
        world.isHostAreaLoaded.mockImplementation(
          (id) => lanterns[ids.indexOf(id)]?.[1] ?? false,
        );
        const hosted = ids.filter((id) => {
          const value = markerOf(id);
          return value !== "" && value !== "not a marker";
        });
        new HostedItemsGuard([gasLanternHostedKind(world)], {
          warn: vi.fn(),
        }).check();
        const gone = hosted.filter((id) => world.isHostAreaLoaded(id));
        expect(world.removeGasLantern.mock.calls.map(([id]) => id)).toEqual(
          gone,
        );
        expect(world.clearLight.mock.calls.map(([id]) => id)).toEqual(gone);
        world.clearLight.mock.invocationCallOrder.forEach((order, i) => {
          expect(order).toBeLessThan(
            world.removeGasLantern.mock.invocationCallOrder[i] ?? 0,
          );
        });
        expect(world.returnItem).not.toHaveBeenCalled();
      },
    ),
  );
});

it("keeps a hosted lantern whose host still exists", () => {
  const { world } = fixture();
  const id = asGasLanternId("lantern");
  world.loadedGasLanterns.mockReturnValue([id]);
  world.host.mockReturnValue(
    encodeHost({
      kind: "top",
      hostType: "camp_table",
      id: asTableId("table"),
      at: { x: 0, z: 0 },
    }),
  );
  world.hostExists.mockImplementation((hostId) => hostId === "table");
  new HostedItemsGuard([gasLanternHostedKind(world)], {
    warn: vi.fn(),
  }).check();
  expect(world.removeGasLantern).not.toHaveBeenCalled();
  expect(world.clearLight).not.toHaveBeenCalled();
});

it("refuses when other gear stands in its cells and keeps the item", () => {
  const { actions, world } = fixture();
  vi.mocked(world.occupancy.isOccupied).mockReturnValue(true);
  expect(actions.place.execute(cmd)).toBe(false);
  expect(world.occupancy.isOccupied).toHaveBeenCalledExactlyOnceWith(
    dimension,
    [{ x: 4, y: 61, z: 5 }],
  );
  expect(world.consumeItem).not.toHaveBeenCalled();
  expect(world.spawnGasLantern).not.toHaveBeenCalled();
});
