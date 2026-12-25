import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import {
  groundPlanFree,
  hasClearance,
  placeOnBlockTop,
  placeOnCells,
  placeOnGround,
} from "../../../src/application/shared/groundPlacement";
import type { GearOccupancy } from "../../../src/application/shared/ports/gearOccupancy";
import type { GroundCellsWorld } from "../../../src/application/shared/ports/groundCells";
import type { ItemPayment } from "../../../src/application/shared/ports/itemPayment";
import {
  CHAIR_SPEC,
  DUTCH_OVEN_SPEC,
  FIRE_PIT_SPEC,
  GAS_LANTERN_SPEC,
  ROOF_TENT_SPEC,
  TABLE_SPEC,
  TENT_SPEC,
} from "../../../src/domain/camp/spec";
import { FURNITURE_SPEC } from "../../../src/domain/resort/furniture";
import {
  BEACH_CHAIR_SPEC,
  PARASOL_SPEC,
} from "../../../src/domain/resort/spec";
import type { BlockFace } from "../../../src/domain/shared/blockFace";
import { type Cell, cellOf } from "../../../src/domain/shared/cells";
import { snapYaw } from "../../../src/domain/shared/facing";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import type { Vec3 } from "../../../src/domain/shared/vec";

const dimension = asDimensionId("overworld");
const player = asPlayerId("player");
const cellKey = (at: Vec3) => `${at.x},${at.y},${at.z}`;
const position = fc
  .record({
    x: fc.integer({ min: -1000, max: 1000 }),
    y: fc.integer({ min: -64, max: 320 }),
    z: fc.integer({ min: -1000, max: 1000 }),
  })
  .map(cellOf);
const specArbitrary = fc.record({
  clearance: fc.integer({ min: 1, max: 3 }),
  refuses: fc.shuffledSubarray(["vehicle", "camp"] as const),
  yawStep: fc.constantFrom(30, 45, 90, 180),
});
const commandArbitrary = fc.record({
  player: fc.constant(player),
  dimension: fc.constant(dimension),
  block: position,
  yaw: fc.double({ min: -720, max: 720, noNaN: true }),
  slot: fc.integer({ min: 0, max: 8 }),
});

function fixture(creative = false, consumeResult = true, failSpawn = false) {
  const nonAir = new Set<string>();
  const own = new Set<string>();
  const vehicle = new Set<string>();
  const camp = new Set<string>();
  const world = {
    occupancy: { isOccupied: () => false },
    isAir: vi.fn((_dimension, at) => !nonAir.has(cellKey(at))),
    isOwnBlock: vi.fn((_dimension, at) => own.has(cellKey(at))),
    isVehicleSpace: vi.fn((_dimension, at) => vehicle.has(cellKey(at))),
    isCampSpace: vi.fn((_dimension, at) => camp.has(cellKey(at))),
    isCreative: vi.fn(() => creative),
    consumeItem: vi.fn(() => consumeResult),
    refund: vi.fn(),
  } satisfies GroundCellsWorld & ItemPayment & { occupancy: GearOccupancy };
  const item = {
    isNear: vi.fn(() => false),
    spawn: vi.fn(() => (failSpawn ? undefined : "item")),
  };
  return { world, nonAir, own, vehicle, camp, item };
}

it("checks each gear spec against the protected spaces in a clearance cell", async () => {
  const campGear = [
    CHAIR_SPEC,
    TABLE_SPEC,
    FIRE_PIT_SPEC,
    DUTCH_OVEN_SPEC,
    GAS_LANTERN_SPEC,
    TENT_SPEC,
    ROOF_TENT_SPEC,
  ];
  const resortGear = [
    BEACH_CHAIR_SPEC,
    PARASOL_SPEC,
    ...Object.values(FURNITURE_SPEC),
  ];
  await fc.assert(
    fc.property(position, fc.boolean(), fc.boolean(), (cell, vehicle, camp) => {
      for (const [specs, allowed] of [
        [campGear, !vehicle],
        [resortGear, !vehicle && !camp],
      ] as const) {
        for (const spec of specs) {
          const fake = fixture();
          if (vehicle) fake.vehicle.add(cellKey(cell));
          if (camp) fake.camp.add(cellKey(cell));
          expect(
            placeOnCells(
              {
                dimension,
                occupancy: fake.world.occupancy,
                cells: fake.world,
                payment: fake.world,
              },
              {
                support: [],
                occupies: [cell],
                clear: [cell],
                refuses: spec.refuses,
              },
              { player, slot: 0 },
              fake.item.spawn,
            ).placed,
          ).toBe(allowed);
        }
      }
    }),
  );
});

const patch = [
  cellOf({ x: 0, y: 0, z: 0 }),
  cellOf({ x: 0, y: 1, z: 0 }),
  cellOf({ x: 1, y: 0, z: 0 }),
  cellOf({ x: 1, y: 1, z: 0 }),
];
const subset = fc.subarray(patch);
const optionalCells = fc.option(subset, { nil: undefined });
const siteModel = fc.record({
  occupied: subset,
  solid: subset,
  air: subset,
  own: subset,
  vehicle: subset,
  camp: optionalCells,
});
const planModel = fc
  .record({
    occupies: subset,
    support: subset,
    notOwn: optionalCells,
    clear: subset,
    guarded: optionalCells,
    refuses: fc.subarray(["vehicle", "camp"] as const),
    spacing: fc.option(fc.boolean(), { nil: undefined }),
  })
  .map(({ spacing, ...checks }) => ({
    ...checks,
    spacing,
    request: {
      ...checks,
      spacing: spacing === undefined ? undefined : () => spacing,
    },
  }));

const sites = siteModel.map((model) => {
  const includes = (set: Cell[]) => (d: typeof dimension, cell: Cell) =>
    d === dimension && set.includes(cell);
  const site = {
    occupancy: {
      isOccupied: (d: typeof dimension, cells: readonly Cell[]) =>
        cells.some((c) => includes(model.occupied)(d, c)),
    },
    dimension,
    cells: {
      isSolidTop: includes(model.solid),
      isAir: includes(model.air),
      isOwnBlock: includes(model.own),
      isVehicleSpace: includes(model.vehicle),
      isCampSpace: model.camp && includes(model.camp),
    },
  };
  return { model, site };
});

it("groundPlanFree requires support, allowed blocks, air, unprotected space, spacing and an unoccupied footprint", async () => {
  await fc.assert(
    fc.property(sites, planModel, ({ model, site }, plan) => {
      const forbidden = new Set(
        plan.refuses.flatMap((space) => model[space] ?? patch),
      );
      const free =
        plan.support.every((cell) => model.solid.includes(cell)) &&
        !plan.notOwn?.some((cell) => model.own.includes(cell)) &&
        plan.clear.every((cell) => model.air.includes(cell)) &&
        !(plan.guarded ?? plan.clear).some((cell) => forbidden.has(cell)) &&
        !plan.occupies.some((c) => model.occupied.includes(c)) &&
        plan.spacing !== false;
      const { request } = plan;
      expect(groundPlanFree(site, request)).toBe(free);
      if (plan.occupies.some((cell) => model.occupied.includes(cell))) {
        const { world: payment, item } = fixture();
        expect(
          placeOnCells(
            { ...site, payment },
            request,
            { player, slot: 0 },
            item.spawn,
          ).placed,
        ).toBe(false);
        expect(payment.isCreative).not.toHaveBeenCalled();
        expect(payment.consumeItem).not.toHaveBeenCalled();
        expect(item.spawn).not.toHaveBeenCalled();
      }
      const withoutOwn = {
        dimension,
        occupancy: site.occupancy,
        cells: { ...site.cells, isOwnBlock: undefined },
      };
      if (plan.notOwn?.length)
        expect(() => groundPlanFree(withoutOwn, request)).toThrow(/isOwnBlock/);
      else expect(groundPlanFree(withoutOwn, request)).toBe(free);
    }),
    { numRuns: 1000 },
  );
});

it("placeOnCells skips payment and spawn on refusal and runs after only for a spawned id", async () => {
  await fc.assert(
    fc.property(
      fc.record({
        site: sites.map(({ site }) => site),
        plan: fc.oneof(
          fc.constant({ support: [], occupies: [], clear: [], refuses: [] }),
          planModel.map(({ request }) => request),
        ),
        creative: fc.boolean(),
        consumeResult: fc.boolean(),
        hasPlayer: fc.boolean(),
        failSpawn: fc.boolean(),
        id: fc.string(),
        slot: fc.integer({ min: 0, max: 8 }),
      }),
      ({
        site,
        plan,
        creative,
        consumeResult,
        hasPlayer,
        failSpawn,
        id,
        slot,
      }) => {
        const free = groundPlanFree(site, plan);
        const { world: payment } = fixture(creative, consumeResult);
        const spawn = vi.fn(() => (failSpawn ? undefined : id));
        const after = vi.fn();
        const owesPayment = free && hasPlayer && !creative;
        const spawnAttempted = free && (!owesPayment || consumeResult);
        const placed = spawnAttempted && !failSpawn;
        const result = placeOnCells(
          { ...site, payment },
          plan,
          { player: hasPlayer ? player : undefined, slot },
          spawn,
          after,
        );
        expect(result).toEqual(
          placed ? { placed: true, id } : { placed: false },
        );
        expect(payment.isCreative).toHaveBeenCalledTimes(
          free && hasPlayer ? 1 : 0,
        );
        expect(payment.consumeItem).toHaveBeenCalledTimes(owesPayment ? 1 : 0);
        expect(spawn).toHaveBeenCalledTimes(spawnAttempted ? 1 : 0);
        if (owesPayment) {
          expect(payment.consumeItem).toHaveBeenCalledWith(player, slot);
          if (spawnAttempted)
            expect(payment.consumeItem).toHaveBeenCalledBefore(spawn);
        }
        if (owesPayment && consumeResult && failSpawn) {
          expect(payment.refund).toHaveBeenCalledExactlyOnceWith(player, slot);
          expect(spawn).toHaveBeenCalledBefore(payment.refund);
        } else expect(payment.refund).not.toHaveBeenCalled();
        if (placed) {
          expect(after).toHaveBeenCalledExactlyOnceWith(id);
          expect(spawn).toHaveBeenCalledBefore(after);
        } else expect(after).not.toHaveBeenCalled();
      },
    ),
  );
});

it("placeOnBlockTop builds a plan only for the top of a non-own block", async () => {
  await fc.assert(
    fc.property(
      position,
      fc.constantFrom<BlockFace>(
        "up",
        "down",
        "north",
        "south",
        "east",
        "west",
      ),
      fc.boolean(),
      (block, face, own) => {
        const { world, own: cells, item } = fixture();
        if (own) cells.add(cellKey(block));
        const plan = vi.fn(() => ({
          support: [],
          occupies: [],
          clear: [],
          refuses: [],
        }));
        const result = placeOnBlockTop(
          {
            dimension,
            occupancy: world.occupancy,
            cells: world,
            payment: world,
            isOwnBlock: world.isOwnBlock,
          },
          { block, face },
          plan,
          { player, slot: 0 },
          item.spawn,
        );
        const usable = face === "up" && !own;
        expect(plan).toHaveBeenCalledTimes(usable ? 1 : 0);
        expect(result.placed).toBe(usable);
        if (face === "up")
          expect(world.isOwnBlock).toHaveBeenCalledExactlyOnceWith(
            dimension,
            block,
          );
        else expect(world.isOwnBlock).not.toHaveBeenCalled();
      },
    ),
  );
});

it("checks only the requested column against the gear's refused spaces", async () => {
  const obstructions = fc.array(
    fc.record({
      nonAir: fc.boolean(),
      vehicle: fc.boolean(),
      camp: fc.boolean(),
    }),
    { minLength: 4, maxLength: 4 },
  );
  await fc.assert(
    fc.property(position, specArbitrary, obstructions, (base, spec, layers) => {
      const fake = fixture();
      for (const [dy, layer] of layers.entries()) {
        const key = cellKey({ ...base, y: base.y + dy });
        if (layer.nonAir) fake.nonAir.add(key);
        if (layer.vehicle) fake.vehicle.add(key);
        if (layer.camp) fake.camp.add(key);
      }
      const column = layers.slice(0, spec.clearance);
      expect(
        hasClearance(fake.world, dimension, base, spec.clearance, spec.refuses),
      ).toBe(
        column.every(
          ({ nonAir, vehicle, camp }) =>
            !nonAir &&
            !(vehicle && spec.refuses.includes("vehicle")) &&
            !(camp && spec.refuses.includes("camp")),
        ),
      );
      expect(hasClearance(fake.world, dimension, base, spec.clearance)).toBe(
        column.every(({ nonAir, vehicle }) => !nonAir && !vehicle),
      );
    }),
  );
});

it("refuses failed payment outside Creative and otherwise spawns once with centered position and snapped yaw", async () => {
  await fc.assert(
    fc.property(commandArbitrary, specArbitrary, (cmd, spec) => {
      for (const creative of [false, true]) {
        for (const consumeResult of [false, true]) {
          const { world, item } = fixture(creative, consumeResult);
          const accepted = creative || consumeResult;
          expect(placeOnGround(world, spec, cmd, item)).toBe(accepted);
          expect(world.isCreative).toHaveBeenCalledExactlyOnceWith(player);
          expect(world.consumeItem).toHaveBeenCalledTimes(creative ? 0 : 1);
          if (!creative)
            expect(world.consumeItem).toHaveBeenCalledWith(player, cmd.slot);
          const at = {
            x: cmd.block.x + 0.5,
            y: cmd.block.y + 1,
            z: cmd.block.z + 0.5,
          };
          expect(item.isNear).toHaveBeenCalledExactlyOnceWith(dimension, at);
          expect(item.spawn).toHaveBeenCalledTimes(accepted ? 1 : 0);
          if (accepted) {
            const yaw = snapYaw(cmd.yaw, spec.yawStep);
            expect(item.spawn).toHaveBeenCalledWith(dimension, at, yaw);
            expect(Math.abs(yaw % spec.yawStep)).toBe(0);
            const delta = ((((yaw - cmd.yaw) % 360) + 540) % 360) - 180;
            expect(Math.abs(delta)).toBeLessThanOrEqual(spec.yawStep / 2);
          }
        }
      }
    }),
  );
});
