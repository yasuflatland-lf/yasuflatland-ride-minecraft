import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  DUTCH_OVEN_FOOTPRINT_PX,
  GAS_LANTERN_FOOTPRINT_PX,
} from "../../../src/domain/camp/spec";
import {
  type BeachChairPose,
  beachChairCells,
  beachChairClearCells,
  beachChairOrigin,
  beachChairPose,
  beachChairPoseAt,
  beachChairSupportCells,
  type ChairForm,
  type ChairState,
  canTakeBack,
  chairPress,
  fold,
  unfold,
} from "../../../src/domain/resort/beachChair";
import { BEACH_CHAIR_SPEC } from "../../../src/domain/resort/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import type { Facing4 } from "../../../src/domain/shared/facing";
import {
  placeOnTop,
  type TopItem,
  type TopRect,
} from "../../../src/domain/shared/tableTop";
import { forward } from "../../../src/domain/shared/vec";

it.each([
  [true, true, "leave"],
  [true, false, "unfold"],
  [false, true, "menu"],
  [false, false, "menu"],
] as const)(
  "routes folded=%s and holdsHostedItem=%s to %s",
  (folded, holdsHostedItem, expected) => {
    expect(chairPress({ folded, holdsHostedItem })).toBe(expected);
  },
);

const cellArb = fc.record({
  x: fc.integer({ min: -1000, max: 1000 }),
  y: fc.integer({ min: -60, max: 300 }),
  z: fc.integer({ min: -1000, max: 1000 }),
});
const yawArb = fc.double({ min: -720, max: 720, noNaN: true });
const stateArb: fc.Arbitrary<ChairState> = fc.record({
  form: fc.constantFrom<ChairForm>("chair", "table"),
  occupied: fc.boolean(),
  somethingOnTop: fc.boolean(),
});
const poseArb = fc
  .tuple(cellArb, yawArb)
  .map(
    ([pressed, yaw]): BeachChairPose => beachChairPose(cellOf(pressed), yaw),
  );

const facingArb = fc.constantFrom<Facing4>(0, 90, 180, 270);

describe("beachChairPose", () => {
  it("lays three cells in a line above the pressed block, the head farthest from the player", async () => {
    await fc.assert(
      fc.property(cellArb, yawArb, (pressed, yaw) => {
        const pose = beachChairPose(cellOf(pressed), yaw);
        const [foot, middle, head] = beachChairCells(pose);
        expect(foot).toEqual({ x: pressed.x, y: pressed.y + 1, z: pressed.z });
        expect(middle.y).toBe(foot.y);
        expect(head.y).toBe(foot.y);
        const dx = middle.x - foot.x;
        const dz = middle.z - foot.z;
        expect(Math.abs(dx) + Math.abs(dz)).toBe(1);
        expect(head).toEqual({
          x: middle.x + dx,
          y: middle.y,
          z: middle.z + dz,
        });
        const toFoot = forward(pose.yaw);
        expect(dx).toBe(0 - Math.round(toFoot.x));
        expect(dz).toBe(0 - Math.round(toFoot.z));
        const facing = forward(yaw);
        expect(dx * facing.x + dz * facing.z).toBeGreaterThanOrEqual(-1e-9);
      }),
    );
  });

  it("lies along the player's facing at each of the four quarter turns", async () => {
    const along: Record<Facing4, { x: number; z: number }> = {
      0: { x: 0, z: 1 },
      90: { x: -1, z: 0 },
      180: { x: 0, z: -1 },
      270: { x: 1, z: 0 },
    };
    await fc.assert(
      fc.property(cellArb, facingArb, (pressed, facing) => {
        const pose = beachChairPose(cellOf(pressed), facing);
        const step = along[facing];
        const foot = { x: pressed.x, y: pressed.y + 1, z: pressed.z };
        expect(beachChairCells(pose)).toEqual(
          [0, 1, 2].map((k) => ({
            x: foot.x + k * step.x,
            y: foot.y,
            z: foot.z + k * step.z,
          })),
        );
        expect(pose.yaw).toBe(((facing + 180) % 360) as Facing4);
      }),
    );
  });

  it("restores the pose from an origin within half a block of its center", async () => {
    await fc.assert(
      fc.property(
        poseArb,
        fc.record({
          x: fc.double({ min: -0.49, max: 0.49, noNaN: true }),
          y: fc.double({ min: -0.49, max: 0.49, noNaN: true }),
          z: fc.double({ min: -0.49, max: 0.49, noNaN: true }),
        }),
        (pose, drift) => {
          const origin = beachChairOrigin(pose);
          expect(
            beachChairPoseAt(
              {
                x: origin.x + drift.x,
                y: origin.y + drift.y,
                z: origin.z + drift.z,
              },
              pose.yaw,
            ),
          ).toEqual(pose);
        },
      ),
    );
  });

  it("puts the origin at the middle cell's centre at floor height", async () => {
    await fc.assert(
      fc.property(poseArb, (pose) => {
        expect(beachChairOrigin(pose)).toEqual({
          x: pose.middle.x + 0.5,
          y: pose.foot.y,
          z: pose.middle.z + 0.5,
        });
      }),
    );
  });
});

describe("beach chair cells", () => {
  it("clear cells are the three floor cells times the headroom, exactly", async () => {
    await fc.assert(
      fc.property(poseArb, (pose) => {
        expect(beachChairClearCells(pose)).toEqual(
          Array.from({ length: BEACH_CHAIR_SPEC.headroom }, (_, up) =>
            beachChairCells(pose).map((cell) => ({ ...cell, y: cell.y + up })),
          ).flat(),
        );
      }),
    );
  });

  it("supports lie directly below the floor cells", async () => {
    await fc.assert(
      fc.property(poseArb, (pose) => {
        const floor = beachChairCells(pose);
        expect(beachChairSupportCells(pose)).toEqual(
          floor.map((c) => ({ ...c, y: c.y - 1 })),
        );
      }),
    );
  });
});

describe("folded table top", () => {
  const { topHalf, topLimit } = BEACH_CHAIR_SPEC;
  const items = [GAS_LANTERN_FOOTPRINT_PX, DUTCH_OVEN_FOOTPRINT_PX];
  const aimArb = fc.record({
    x: fc.double({ min: -topHalf.halfX, max: topHalf.halfX, noNaN: true }),
    z: fc.double({ min: -topHalf.halfZ, max: topHalf.halfZ, noNaN: true }),
  });
  const placeAll = (
    tries: readonly [{ x: number; z: number }, TopRect][],
    limit: number,
  ): TopItem[] => {
    const placed: TopItem[] = [];
    for (const [aim, footprint] of tries) {
      const result = placeOnTop(topHalf, limit, placed, aim, footprint);
      if (result.ok) placed.push({ at: result.at, footprint });
    }
    return placed;
  };

  it("sits inside the bed outline at the bed height", () => {
    expect(topHalf.halfX).toBe(8);
    expect(topHalf.halfZ).toBeLessThan(BEACH_CHAIR_SPEC.cells.length * 8);
  });

  it("holds two ovens end to end, or an oven and two lanterns", () => {
    const oven = DUTCH_OVEN_FOOTPRINT_PX;
    const lantern = GAS_LANTERN_FOOTPRINT_PX;
    const ends: [{ x: number; z: number }, TopRect][] = [
      [{ x: 0, z: -topHalf.halfZ }, oven],
      [{ x: 0, z: topHalf.halfZ }, oven],
    ];
    expect(placeAll(ends, topLimit)).toHaveLength(2);
    const mixed: [{ x: number; z: number }, TopRect][] = [
      [{ x: 0, z: -topHalf.halfZ }, oven],
      [{ x: -topHalf.halfX, z: topHalf.halfZ }, lantern],
      [{ x: topHalf.halfX, z: topHalf.halfZ }, lantern],
    ];
    expect(placeAll(mixed, topLimit)).toHaveLength(3);
  });

  // The origin is the middle cell's centre, so a centre within 8 px of it
  // stands over the middle cell whatever the facing.
  it("keeps every hosted item on the top with its centre over the middle cell", async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.tuple(aimArb, fc.constantFrom(...items)), {
          maxLength: 8,
        }),
        (tries) => {
          for (const { at, footprint } of placeAll(tries, topLimit)) {
            expect(Math.abs(at.x) + footprint.halfX).toBeLessThanOrEqual(
              topHalf.halfX,
            );
            expect(Math.abs(at.z) + footprint.halfZ).toBeLessThanOrEqual(
              topHalf.halfZ,
            );
            expect(Math.abs(at.x)).toBeLessThan(8);
            expect(Math.abs(at.z)).toBeLessThan(8);
          }
        },
      ),
    );
  });

  it("fits as many lanterns as the limit allows in a grid", () => {
    const lantern = GAS_LANTERN_FOOTPRINT_PX;
    const grid: [{ x: number; z: number }, TopRect][] = [];
    for (const x of [-topHalf.halfX, topHalf.halfX])
      for (const z of [-topHalf.halfZ, 0, topHalf.halfZ])
        grid.push([{ x, z }, lantern]);
    expect(placeAll(grid, Number.POSITIVE_INFINITY)).toHaveLength(6);
    expect(placeAll(grid, topLimit)).toHaveLength(topLimit);
  });
});

describe("form rules", () => {
  it("fold and unfold undo each other and refuse for the stated reasons", async () => {
    await fc.assert(
      fc.property(stateArb, (s) => {
        const folded = fold(s);
        if (s.form !== "chair") {
          expect(folded).toEqual({ ok: false, reason: "wrongForm" });
        } else if (s.occupied) {
          expect(folded).toEqual({ ok: false, reason: "occupied" });
        } else {
          expect(folded).toEqual({ ok: true, to: "table" });
          expect(
            unfold({ ...s, form: "table", somethingOnTop: false }),
          ).toEqual({ ok: true, to: "chair" });
        }
        const unfolded = unfold(s);
        if (s.form !== "table") {
          expect(unfolded).toEqual({ ok: false, reason: "wrongForm" });
        } else if (s.somethingOnTop) {
          expect(unfolded).toEqual({ ok: false, reason: "somethingOnTop" });
        } else {
          expect(unfolded).toEqual({ ok: true, to: "chair" });
        }
      }),
    );
  });

  it("refuses to take back while occupied or loaded, in either form", async () => {
    await fc.assert(
      fc.property(stateArb, (s) => {
        const result = canTakeBack(s);
        if (s.occupied)
          expect(result).toEqual({ ok: false, reason: "occupied" });
        else if (s.somethingOnTop)
          expect(result).toEqual({ ok: false, reason: "somethingOnTop" });
        else expect(result).toEqual({ ok: true });
      }),
    );
  });
});

it("refreshes the pose after a positive whole number of dismount scans", () => {
  const { poseRefreshTicks, dismountScanTicks } = BEACH_CHAIR_SPEC;
  expect(dismountScanTicks).toBeGreaterThan(0);
  expect(poseRefreshTicks).toBeGreaterThan(0);
  expect(poseRefreshTicks % dismountScanTicks).toBe(0);
});
