import * as fc from "fast-check";
import type { Cell } from "../../src/domain/shared/cells";
import { asPlayerId, type PlayerId } from "../../src/domain/shared/ids";
import { forward, leftOf, type Vec3 } from "../../src/domain/shared/vec";
import type { NearbyEntity } from "../../src/domain/vehicle/contact";
import type { RawInput } from "../../src/domain/vehicle/driveInput";
import type { VehicleKind } from "../../src/domain/vehicle/kind";
import { profileOf } from "../../src/domain/vehicle/kinds/index";
import {
  DRIVER_SEAT,
  type SeatIndex,
  seatIndex,
} from "../../src/domain/vehicle/seats";
import type { RiderHeld, RiderView } from "../../src/domain/vehicle/vehicle";
import {
  blockCoordinate,
  coordinate,
  normalizedYaw,
  positionIn,
} from "./arbitraries";
import { defined } from "./defined";
import { IDLE } from "./driveInputs";
import { riderView } from "./riders";
import { waterDepth } from "./waterDepth";

type SolidSample =
  | { readonly kind: "none" }
  | { readonly kind: "all" }
  | { readonly kind: "cells"; readonly cells: readonly Vec3[] };

type FuzzAction =
  | { type: "equipment"; seat: SeatIndex; index: number }
  | { type: "headlights"; seat: SeatIndex };

interface RiderSample {
  readonly seat: SeatIndex;
  readonly yaw: number;
  readonly raw: RawInput;
}

/** One tick of a random ride: who sits where, every input, and the sensor readings. */
export interface TickSample {
  /** Ascending seat order; each seat has one fixed rider, `riderId(seat)`. */
  readonly riders: readonly RiderSample[];
  readonly testInput: RawInput | undefined;
  readonly deckSeatInputs: readonly (RawInput | undefined)[];
  readonly depth: number;
  readonly below: boolean;
  readonly onGround: boolean;
  readonly solid: SolidSample;
  readonly blocks: "air" | "stone" | "water" | "mixed";
  readonly nearby: readonly NearbyEntity[];
  readonly actions: readonly FuzzAction[];
  readonly held: RiderHeld | undefined;
  readonly velocity: Vec3;
}

type Draw<T> = { readonly keep: true } | { readonly keep: false; value: T };

const KEEP: Draw<never> = { keep: true };

/** Last tick's value three times out of four, so a stick or Jump stays held over several ticks (ADR 0021, 0039). */
function held<T>(arbitrary: fc.Arbitrary<T>): fc.Arbitrary<Draw<T>> {
  return fc.oneof(
    { arbitrary: fc.constant(KEEP), weight: 3 },
    {
      arbitrary: arbitrary.map((value): Draw<T> => ({ keep: false, value })),
      weight: 1,
    },
  );
}

function resolve<T>(draw: Draw<T>, last: T): T {
  return draw.keep ? last : draw.value;
}

const number = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true });

// Doubles cluster near zero. Sustained throttle on dry ground lets the blade and paver work.
const throttle = fc.oneof(number(-1, 1), fc.constantFrom(-1, 1));
const rawInput = fc.record({
  moveX: number(-1, 1),
  moveY: throttle,
  jump: fc.boolean(),
});

const heldRawInput = fc.record({
  moveX: held(number(-1, 1)),
  moveY: held(throttle),
  jump: held(fc.boolean()),
});

// Keep walls and contacts close enough to intersect the body and its probes.
const wallCell = fc.record({
  x: blockCoordinate(6),
  y: fc.integer({ min: -2, max: 4 }),
  z: blockCoordinate(6),
});
const solid: fc.Arbitrary<SolidSample> = fc.oneof(
  { weight: 4, arbitrary: fc.constant({ kind: "none" } as const) },
  { weight: 1, arbitrary: fc.constant({ kind: "all" } as const) },
  {
    weight: 3,
    arbitrary: fc.record({
      kind: fc.constant("cells" as const),
      cells: fc.array(wallCell, { maxLength: 12 }),
    }),
  },
);

export function solidAtOf(
  sample: SolidSample,
  location: Vec3,
): (offset: Vec3) => boolean {
  if (sample.kind !== "cells") return () => sample.kind === "all";
  return (offset) => {
    const x = Math.floor(location.x + offset.x);
    const y = Math.floor(location.y + offset.y);
    const z = Math.floor(location.z + offset.z);
    return sample.cells.some((c) => c.x === x && c.y === y && c.z === z);
  };
}

const materials = [
  "minecraft:air",
  "minecraft:stone",
  "minecraft:water",
  "minecraft:grass_block",
];
export function blockTypesOf(
  sample: TickSample["blocks"],
): (cells: readonly Cell[]) => string[] {
  if (sample !== "mixed")
    return (cells) => cells.map(() => `minecraft:${sample}`);
  return (cells) =>
    cells.map(({ x, y, z }) => {
      const hash =
        Math.imul(x, 73856093) ^
        Math.imul(y, 19349663) ^
        Math.imul(z, 83492791);
      return defined(materials[hash & 3], "mixed block");
    });
}

const nearby = fc
  .array(
    fc.record({
      offset: fc.record({
        x: coordinate(5),
        y: coordinate(2),
        z: coordinate(5),
      }),
      hostile: fc.option(fc.boolean(), { nil: undefined }),
    }),
    { maxLength: 3 },
  )
  .map((entities) =>
    entities.map(({ offset, hostile }, i) => ({
      id: `e${i}`,
      offset,
      ...(hostile === undefined ? {} : { hostile }),
    })),
  );

const velocity = fc.oneof(
  {
    weight: 9,
    arbitrary: fc.record({
      x: number(-2, 2),
      y: number(-1, 1),
      z: number(-2, 2),
    }),
  },
  { weight: 1, arbitrary: positionIn(40) },
);

function actions(
  seat: fc.Arbitrary<SeatIndex>,
): fc.Arbitrary<readonly FuzzAction[]> {
  return fc.oneof(
    { weight: 8, arbitrary: fc.constant([]) },
    fc
      .record({
        type: fc.constant("equipment" as const),
        seat,
        index: fc.nat(),
      })
      .map((a) => [a]),
    fc
      .record({ type: fc.constant("headlights" as const), seat })
      .map((a) => [a]),
  );
}

export const flatGround: TickSample = {
  riders: [],
  testInput: undefined,
  deckSeatInputs: [],
  depth: 0,
  below: false,
  onGround: true,
  solid: { kind: "none" },
  blocks: "air",
  nearby: [],
  actions: [],
  held: undefined,
  velocity: { x: 0, y: 0, z: 0 },
};

const parking: TickSample = {
  ...flatGround,
  riders: [{ seat: DRIVER_SEAT, yaw: 0, raw: IDLE }],
};

export const riderId = (seat: SeatIndex): PlayerId => asPlayerId(`p${seat}`);

/** Random rides for `kind` of 1 to `maxTicks` ticks before optional parking; a seat drawn on one tick and not the next is a departure. */
export function tickSamples(
  kind: VehicleKind,
  maxTicks: number,
  options: { park?: boolean } = {},
): fc.Arbitrary<TickSample[]> {
  const profile = profileOf(kind);
  const seats = Array.from(profile.seats.positions.keys(), seatIndex);
  const deckSeatCount =
    profile.seats.positions.length + (profile.heldSeats?.positions.length ?? 0);
  const perSeat = <T>(arbitrary: fc.Arbitrary<T>) =>
    fc.array(arbitrary, { minLength: seats.length, maxLength: seats.length });
  const draw = fc.record({
    riders: held(fc.subarray(seats)),
    yaws: perSeat(normalizedYaw),
    raws: perSeat(heldRawInput),
    testInput: held(fc.option(rawInput, { nil: undefined })),
    deckSeatInputs: held(
      fc.array(fc.option(rawInput, { nil: undefined }), {
        maxLength: deckSeatCount,
      }),
    ),
    depth: fc.oneof(waterDepth, fc.constant(0)),
    below: fc.boolean(),
    onGround: fc.boolean(),
    solid: held(solid),
    blocks: fc.constantFrom<TickSample["blocks"]>(
      "air",
      "stone",
      "water",
      "mixed",
    ),
    nearby,
    velocity,
    actions: actions(fc.constantFrom(...seats)),
    holdingStone: fc.boolean(),
  });
  return fc
    .array(draw, { minLength: 1, maxLength: maxTicks, size: "max" })
    .map((draws) => {
      let seated: readonly SeatIndex[] = [];
      let raws: readonly RawInput[] = seats.map(() => IDLE);
      let testInput: RawInput | undefined;
      let deckSeatInputs: readonly (RawInput | undefined)[] = [];
      let wall: SolidSample = { kind: "none" };
      const samples = draws.map((d): TickSample => {
        wall = resolve(d.solid, wall);
        seated = resolve(d.riders, seated);
        raws = raws.map((last, seat) => {
          const next = defined(d.raws[seat], `raw for seat ${seat}`);
          return {
            moveX: resolve(next.moveX, last.moveX),
            moveY: resolve(next.moveY, last.moveY),
            jump: resolve(next.jump, last.jump),
          };
        });
        testInput = resolve(d.testInput, testInput);
        deckSeatInputs = resolve(d.deckSeatInputs, deckSeatInputs);
        return {
          riders: seated.map((seat) => ({
            seat,
            yaw: defined(d.yaws[seat], `yaw for seat ${seat}`),
            raw: defined(raws[seat], `raw for seat ${seat}`),
          })),
          testInput,
          deckSeatInputs,
          depth: d.depth,
          below: d.below,
          onGround: d.onGround,
          solid: wall,
          blocks: d.blocks,
          nearby: d.nearby,
          actions: d.actions,
          held: d.holdingStone ? { block: "minecraft:stone" } : undefined,
          velocity: d.velocity,
        };
      });
      if (options.park) {
        for (let i = 0; i < 60; i++) samples.push(parking);
      }
      return samples;
    });
}

export function riderViews(
  kind: VehicleKind,
  riders: readonly RiderSample[],
  yaw: number,
  held?: RiderHeld,
): RiderView[] {
  const profile = profileOf(kind);
  const f = forward(yaw);
  const l = leftOf(f);
  return riders.map(({ seat, yaw: riderYaw, raw }) => {
    const s = defined(profile.seats.positions[seat], `seat ${seat}`);
    return riderView(riderId(seat), {
      seat,
      offset: { x: l.x * s.x + f.x * s.z, z: l.z * s.x + f.z * s.z },
      held,
      yaw: riderYaw,
      raw,
    });
  });
}
