import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  type Cell,
  cellCenter,
  cellKey,
  cellOf,
  sameCell,
} from "../../../src/domain/shared/cells";
import { CLEARABLE_DECORATIONS } from "../../../src/domain/shared/decorations";
import {
  bodyOpen,
  floorHolds,
  isStandable,
  STAND_HAZARDS,
  type StandSample,
} from "../../../src/domain/shared/standing";
import {
  deckStandPolicy,
  overflowExitSpot,
  SEAT_EXIT_POLICY,
  seatExitSpot,
} from "../../../src/domain/vehicle/seatExit";
import { blockCoordinate, blockY } from "../../support/arbitraries";

const berry = "minecraft:sweet_berry_bush";
const hazards = new Set([...STAND_HAZARDS, berry]);
const air: StandSample = {
  typeId: "minecraft:air",
  isAir: true,
  isLiquid: false,
  solidTop: false,
};
const solidStone: StandSample = {
  typeId: "minecraft:stone",
  isAir: false,
  isLiquid: false,
  solidTop: true,
};
const block = (typeId: string): StandSample => ({
  ...solidStone,
  typeId,
  solidTop: false,
  isLiquid: [
    "minecraft:water",
    "minecraft:lava",
    "minecraft:flowing_lava",
  ].includes(typeId),
});
const cover = fc.oneof(
  fc
    .constantFrom(
      "minecraft:light_block_0",
      "minecraft:light_block_15",
      "minecraft:white_carpet",
      "minecraft:short_grass",
      "minecraft:dandelion",
    )
    .map(block),
  fc.integer({ min: 0, max: 7 }).map((snowHeight) => ({
    ...block("minecraft:snow_layer"),
    snowHeight,
  })),
);
const hazardFree = fc.oneof(
  fc.constant(undefined),
  fc.constantFrom(berry, "minecraft:water", "minecraft:torch").map(block),
  cover,
);
const hazard = fc.constantFrom(...STAND_HAZARDS).map(block);
const varied = fc.oneof(hazardFree, hazard);

function exitSamples(varied: fc.Arbitrary<StandSample | undefined>) {
  const body = fc.oneof(
    { weight: 8, arbitrary: fc.constant(air) },
    fc.constant(solidStone),
    varied,
  );
  const floor = fc.oneof(
    { weight: 3, arbitrary: fc.constant(solidStone) },
    fc.constant(air),
    varied,
  );
  return { body, floor };
}

const { body, floor } = exitSamples(varied);
const height = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom(0.5, 0.9375) },
  fc.constantFrom(0, 0.49),
);
const coordinate = blockCoordinate();
const horizontal = fc
  .tuple(coordinate, fc.constantFrom(0, 0.25, 0.299, 0.5, 0.701, 0.75))
  .map(([n, offset]) => n + offset);
const point = fc.record({
  x: horizontal,
  y: fc.tuple(blockY, height).map(([n, offset]) => n + offset),
  z: horizontal,
});

function exitCells(varied: fc.Arbitrary<StandSample | undefined>) {
  const { body, floor } = exitSamples(varied);
  return fc.record({
    below: floor,
    feet: fc.oneof(body, fc.constant(block("minecraft:stone_slab"))),
    blocks: fc.array(body, { minLength: 26, maxLength: 26 }),
  });
}

function cellMap(
  center: Cell,
  samples: {
    below: StandSample | undefined;
    feet: StandSample | undefined;
    blocks: (StandSample | undefined)[];
  },
) {
  const { below, feet, blocks } = samples;
  const cells = new Map<string, StandSample | undefined>();
  cells.set(cellKey({ ...center, y: center.y - 1 }), below);
  let index = 0;
  for (const dx of [-1, 0, 1]) {
    for (const dz of [-1, 0, 1]) {
      for (const dy of [0, 1, 2]) {
        const cell = cellOf({
          x: center.x + dx,
          y: center.y + dy,
          z: center.z + dz,
        });
        cells.set(
          cellKey(cell),
          sameCell(cell, center) ? feet : blocks[index++],
        );
      }
    }
  }
  return (cell: Cell) => cells.get(cellKey(cell));
}

function covered(sample: StandSample | undefined): boolean {
  if (!sample || sample.typeId === berry || STAND_HAZARDS.has(sample.typeId))
    return false;
  if (sample.typeId === "minecraft:snow_layer")
    return (sample.snowHeight ?? 8) <= 3;
  return (
    sample.isAir ||
    sample.typeId.startsWith("minecraft:light_block") ||
    sample.typeId.endsWith("_carpet") ||
    CLEARABLE_DECORATIONS.has(sample.typeId)
  );
}

it("refuses a clear seat exit over magma", () => {
  const at = { x: 0.5, y: 0, z: 0.5 };
  const magma = { ...solidStone, typeId: "minecraft:magma" };
  expect(
    seatExitSpot(at, (cell) => (cell.y < 0 ? magma : air)),
  ).toBeUndefined();
});

it("refuses a cactus beside a raised floor within the player's box", () => {
  const at = { x: 0.75, y: 0.9375, z: 0.5 };
  const sample = (cell: Cell) => {
    if (cell.y <= 0) return solidStone;
    if (cell.x === 1 && cell.y === 1) return block("minecraft:cactus");
    return air;
  };
  expect(seatExitSpot(at, sample)).toBeUndefined();
});

it("keeps the floor and every overlapping body cell free of hazards", async () => {
  await fc.assert(
    fc.property(
      point,
      hazard,
      fc.constantFrom(-1, 0, 1, 2),
      fc.constantFrom(-0.299, 0.299),
      fc.constantFrom(-0.299, 0.299),
      fc.boolean(),
      (at, danger, dy, dx, dz, raised) => {
        const center = cellOf(at);
        const hazardousCell = cellOf({
          x: dy < 0 ? at.x : at.x + dx,
          y: center.y + dy,
          z: dy < 0 ? at.z : at.z + dz,
        });
        const sample = (cell: Cell) => {
          if (sameCell(cell, hazardousCell)) return danger;
          return cell.y < center.y || (raised && sameCell(cell, center))
            ? solidStone
            : air;
        };
        const spot = seatExitSpot(at, sample);
        if (!spot) return;
        const row = Math.floor(spot.y);
        expect(
          STAND_HAZARDS.has(sample({ ...center, y: row - 1 }).typeId),
        ).toBe(false);
        for (const x of [-0.299, 0.299]) {
          for (const z of [-0.299, 0.299]) {
            for (const y of [row, row + 1]) {
              const cell = cellOf({ x: spot.x + x, y, z: spot.z + z });
              expect(STAND_HAZARDS.has(sample(cell).typeId)).toBe(false);
            }
          }
        }
      },
    ),
  );
});

it("matches the hazard-free policy on maps without hazards", async () => {
  const hazardFreePolicy = { ...SEAT_EXIT_POLICY, hazards: new Set<string>() };
  const open = fc.record({
    below: fc.constantFrom(solidStone, block(berry)),
    feet: fc.constant(air),
    blocks: fc.constant(Array<StandSample>(26).fill(air)),
  });
  await fc.assert(
    fc.property(point, fc.oneof(open, exitCells(hazardFree)), (at, samples) => {
      const sample = cellMap(cellOf(at), samples);
      expect(seatExitSpot(at, sample)).toEqual(
        seatExitSpot(at, sample, hazardFreePolicy),
      );
    }),
  );
});

it("chooses the first supported row with clearance across the whole player box", async () => {
  await fc.assert(
    fc.property(point, exitCells(varied), (at, samples) => {
      const center = cellOf(at);
      const sample = cellMap(center, samples);
      const candidates = [at];
      if (at.y - center.y >= 0.5) candidates.push({ ...at, y: center.y + 1 });
      const expected = candidates.find((candidate) => {
        const row = Math.floor(candidate.y);
        const support = sample({ ...center, y: row - 1 });
        if (
          !support ||
          support.isLiquid ||
          STAND_HAZARDS.has(support.typeId) ||
          covered(support)
        )
          return false;
        for (
          let x = Math.floor(at.x - 0.299);
          x <= Math.floor(at.x + 0.299);
          x++
        ) {
          for (
            let z = Math.floor(at.z - 0.299);
            z <= Math.floor(at.z + 0.299);
            z++
          ) {
            for (const y of [row, row + 1]) {
              if (!covered(sample(cellOf({ x, y, z })))) return false;
            }
          }
        }
        return true;
      });
      const spot = seatExitSpot(at, sample);
      expect(spot).toEqual(expected);
      if (!spot) return;
      const row = Math.floor(spot.y);
      expect(
        floorHolds(sample({ ...center, y: row - 1 }), SEAT_EXIT_POLICY),
      ).toBe(true);
      for (const dx of [-0.299, 0.299]) {
        for (const dz of [-0.299, 0.299]) {
          for (const y of [row, row + 1]) {
            const cell = cellOf({ x: at.x + dx, y, z: at.z + dz });
            expect(bodyOpen(sample(cell), SEAT_EXIT_POLICY)).toBe(true);
          }
        }
      }
    }),
  );
});

it("filters hazardous support for overflow without raising the centered exit", async () => {
  await fc.assert(
    fc.property(point, floor, body, body, (at, below, feet, head) => {
      const center = cellOf(at);
      const cells = new Map([
        [cellKey({ ...center, y: center.y - 1 }), below],
        [cellKey(center), feet],
        [cellKey({ ...center, y: center.y + 1 }), head],
      ]);
      const sample = (cell: Cell) => cells.get(cellKey(cell));
      const spot = overflowExitSpot(center, sample);
      const safe =
        below &&
        !hazards.has(below.typeId) &&
        !below.isLiquid &&
        !covered(below) &&
        covered(feet) &&
        covered(head);
      expect(spot).toEqual(safe ? cellCenter(center) : undefined);
      if (!below || !hazards.has(below.typeId)) {
        expect(spot).toEqual(seatExitSpot(cellCenter(center), sample));
      }
    }),
  );
});

it("opens deck cells for light and the room predicate without requiring support", () => {
  const door = block("yasu_ride:camper_fridge_door");
  const policy = deckStandPolicy((id) => id === door.typeId);
  expect(
    isStandable(door, block("minecraft:light_block_0"), undefined, policy),
  ).toBe(true);
  expect(
    isStandable(air, block("minecraft:short_grass"), undefined, policy),
  ).toBe(false);
});

it.each([...hazards])(
  "checks %s under a clear exit for each rider type",
  (typeId) => {
    const feet = cellOf({ x: 0, y: 0, z: 0 });
    const sample = (cell: Cell) => (cell.y < 0 ? block(typeId) : air);
    expect(overflowExitSpot(feet, sample)).toBeUndefined();
    expect(seatExitSpot(cellCenter(feet), sample)).toEqual(
      typeId === berry ? cellCenter(feet) : undefined,
    );
  },
);
