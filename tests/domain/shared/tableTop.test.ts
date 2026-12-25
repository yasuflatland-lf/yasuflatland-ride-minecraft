import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  DUTCH_OVEN_FOOTPRINT_PX,
  GAS_LANTERN_FOOTPRINT_PX,
  TABLE_SPOTS,
  TABLE_TOP_HALF_PX,
  TABLE_TOP_LIMIT,
} from "../../../src/domain/camp/spec";
import {
  aimOnPlane,
  type LocalPoint,
  placeOnTop,
  type TopItem,
  type TopRect,
} from "../../../src/domain/shared/tableTop";
import { point2In } from "../../support/arbitraries";

// Independent aims and items must overlap on a tabletop measured in pixels.
const point = point2In(40);
const size = fc.double({ min: 0.25, max: 20, noNaN: true });
const footprint = fc.record({ halfX: size, halfZ: size });
const item = fc.record({ at: point, footprint });
const items = fc.array(item, { maxLength: 8 });
const limit = fc.integer({ min: 1, max: 10 });

// Inputs that pass the limit and size checks, with existing items spread over
// the top and aims both on and off it, so most runs reach the clamp and overlap
// checks. fc.double crowds its draws near zero, so these fractions of the top
// come from evenly spread integers instead.
function fraction(min: number, max: number) {
  return fc
    .noBias(fc.integer({ min: min * 1000, max: max * 1000 }))
    .map((n) => n / 1000);
}
const share = fraction(0.05, 0.5);
const offset = fraction(-1, 1);
const roomyCase = fc
  .record({
    top: footprint,
    shape: fc.record({ x: share, z: share }),
    others: fc.array(fc.record({ u: offset, v: offset, x: share, z: share }), {
      maxLength: 4,
    }),
    aim: fc.record({ u: fraction(-2, 2), v: fraction(-2, 2) }),
    spare: fc.integer({ min: 1, max: 3 }),
  })
  .map(({ top, shape, others, aim, spare }) => {
    const existing: TopItem[] = others.map(({ u, v, x, z }) => ({
      at: { x: u * top.halfX, z: v * top.halfZ },
      footprint: { halfX: x * top.halfX, halfZ: z * top.halfZ },
    }));
    return {
      top,
      shape: { halfX: shape.x * top.halfX, halfZ: shape.z * top.halfZ },
      existing,
      aim: { x: aim.u * top.halfX, z: aim.v * top.halfZ },
      cap: existing.length + spare,
    };
  });

function span(center: number, half: number): readonly [number, number] {
  return [center - half, center + half];
}

// Written as interval intersection rather than as the center distance the
// implementation uses, so a shared mistake in both is less likely.
function overlaps(a: TopItem, b: TopItem): boolean {
  const sharesLength = (
    [aLow, aHigh]: readonly [number, number],
    [bLow, bHigh]: readonly [number, number],
  ) => Math.min(aHigh, bHigh) > Math.max(aLow, bLow);
  return (
    sharesLength(
      span(a.at.x, a.footprint.halfX),
      span(b.at.x, b.footprint.halfX),
    ) &&
    sharesLength(
      span(a.at.z, a.footprint.halfZ),
      span(b.at.z, b.footprint.halfZ),
    )
  );
}

// Items placed by clamping often touch exactly along an edge, where the
// interval form above and the rule's center-distance form round differently.
// Touching is allowed, so a case within rounding of touching has no single
// right answer and is skipped.
const EDGE_EPSILON = 1e-9;
function nearlyTouches(a: TopItem, b: TopItem): boolean {
  const gap = (aAt: number, aHalf: number, bAt: number, bHalf: number) =>
    Math.abs(aAt - bAt) - (aHalf + bHalf);
  const gapX = gap(a.at.x, a.footprint.halfX, b.at.x, b.footprint.halfX);
  const gapZ = gap(a.at.z, a.footprint.halfZ, b.at.z, b.footprint.halfZ);
  return (
    (Math.abs(gapX) < EDGE_EPSILON && gapZ < EDGE_EPSILON) ||
    (Math.abs(gapZ) < EDGE_EPSILON && gapX < EDGE_EPSILON)
  );
}

function clampInside(top: TopRect, shape: TopRect, aim: LocalPoint) {
  const limitTo = (value: number, half: number) =>
    Math.min(Math.max(value, -half), half);
  return {
    x: limitTo(aim.x, top.halfX - shape.halfX),
    z: limitTo(aim.z, top.halfZ - shape.halfZ),
  };
}

it("keeps accepted footprints inside the top and clear of existing items", async () => {
  await fc.assert(
    fc.property(roomyCase, ({ top, shape, existing, aim, cap }) => {
      const result = placeOnTop(top, cap, existing, aim, shape);
      const at = clampInside(top, shape, aim);
      fc.pre(
        !existing.some((other) =>
          nearlyTouches({ at, footprint: shape }, other),
        ),
      );
      const blocked = existing.some((other) =>
        overlaps({ at, footprint: shape }, other),
      );
      if (blocked) {
        expect(result).toEqual({ ok: false, reason: "overlap" });
        return;
      }
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      // toEqual tells -0 from 0, which name the same spot on the top.
      expect([result.at.x + 0, result.at.z + 0]).toEqual([at.x + 0, at.z + 0]);
      expect(result.at.x).toBeGreaterThanOrEqual(-top.halfX + shape.halfX);
      expect(result.at.x).toBeLessThanOrEqual(top.halfX - shape.halfX);
      expect(result.at.z).toBeGreaterThanOrEqual(-top.halfZ + shape.halfZ);
      expect(result.at.z).toBeLessThanOrEqual(top.halfZ - shape.halfZ);
    }),
  );
});

it("returns an already valid aim unchanged", async () => {
  const topSize = fc.double({ min: 8, max: 20, noNaN: true });
  const itemSize = fc.double({ min: 0.25, max: 4, noNaN: true });
  const aimCoordinate = fc.double({ min: -4, max: 4, noNaN: true });
  await fc.assert(
    fc.property(
      fc.record({ halfX: topSize, halfZ: topSize }),
      fc.record({ halfX: itemSize, halfZ: itemSize }),
      fc.record({ x: aimCoordinate, z: aimCoordinate }),
      items,
      (top, shape, aim, candidates) => {
        const existing = candidates.filter(
          (other) => !overlaps({ at: aim, footprint: shape }, other),
        );
        const result = placeOnTop(
          top,
          existing.length + 1,
          existing,
          aim,
          shape,
        );
        expect(result).toEqual({ ok: true, at: aim });
        if (!result.ok) return;
        expect(result.at.x).toBe(aim.x);
        expect(result.at.z).toBe(aim.z);
      },
    ),
  );
});

it("clamps idempotently", async () => {
  await fc.assert(
    fc.property(roomyCase, ({ top, shape, existing, aim, cap }) => {
      const result = placeOnTop(top, cap, existing, aim, shape);
      if (!result.ok) return;
      expect(placeOnTop(top, cap, existing, result.at, shape)).toEqual(result);
    }),
  );
});

it("refuses full tops before checking size or overlap, whatever the aim", async () => {
  await fc.assert(
    fc.property(
      footprint,
      items,
      point,
      footprint,
      (top, existing, aim, shape) => {
        for (const cap of [existing.length, Math.max(0, existing.length - 1)])
          expect(placeOnTop(top, cap, existing, aim, shape)).toEqual({
            ok: false,
            reason: "full",
          });
      },
    ),
  );
});

it("does not depend on the order of existing items", async () => {
  await fc.assert(
    fc.property(
      footprint,
      limit,
      items,
      point,
      footprint,
      (top, cap, existing, aim, shape) => {
        expect(
          placeOnTop(top, cap, [...existing].reverse(), aim, shape),
        ).toEqual(placeOnTop(top, cap, existing, aim, shape));
      },
    ),
  );
});

it("refuses a footprint larger than the top on either axis before overlap", async () => {
  await fc.assert(
    fc.property(footprint, point, size, (top, aim, excess) => {
      for (const axis of ["halfX", "halfZ"] as const) {
        const shape: TopRect = { ...top, [axis]: top[axis] + excess };
        expect(
          placeOnTop(top, 2, [{ at: aim, footprint: top }], aim, shape),
        ).toEqual({ ok: false, reason: "tooBig" });
      }
    }),
  );
});

it("accepts Dutch ovens at both old table spots", () => {
  const existing: TopItem[] = [];
  for (const aim of TABLE_SPOTS) {
    expect(
      placeOnTop(
        TABLE_TOP_HALF_PX,
        TABLE_TOP_LIMIT,
        existing,
        aim,
        DUTCH_OVEN_FOOTPRINT_PX,
      ),
    ).toEqual({ ok: true, at: aim });
    existing.push({ at: aim, footprint: DUTCH_OVEN_FOOTPRINT_PX });
  }
});

it("allows touching edges on either axis but refuses a 1e-6 px overlap without nudging", () => {
  const shape = GAS_LANTERN_FOOTPRINT_PX;
  const top = { halfX: 20, halfZ: 20 };
  const existing = [{ at: { x: 0, z: 0 }, footprint: shape }];
  for (const [axis, half] of [
    ["x", shape.halfX],
    ["z", shape.halfZ],
  ] as const) {
    const aim = { x: 0, z: 0, [axis]: 2 * half };
    expect(placeOnTop(top, TABLE_TOP_LIMIT, existing, aim, shape)).toEqual({
      ok: true,
      at: aim,
    });
    expect(
      placeOnTop(
        top,
        TABLE_TOP_LIMIT,
        existing,
        { ...aim, [axis]: 2 * half - 1e-6 },
        shape,
      ),
    ).toEqual({ ok: false, reason: "overlap" });
  }
});

it("checks overlap at the clamped point", () => {
  expect(
    placeOnTop(
      TABLE_TOP_HALF_PX,
      TABLE_TOP_LIMIT,
      [{ at: { x: 9.25, z: 0 }, footprint: DUTCH_OVEN_FOOTPRINT_PX }],
      { x: 40, z: 0 },
      DUTCH_OVEN_FOOTPRINT_PX,
    ),
  ).toEqual({ ok: false, reason: "overlap" });
});

const rayCoordinate = fc.integer({ min: -1000, max: 1000 });
it("intersects the forward ray with the plane", async () => {
  await fc.assert(
    fc.property(
      fc.record({ x: rayCoordinate, y: rayCoordinate, z: rayCoordinate }),
      fc.record({
        x: rayCoordinate,
        y: fc.integer({ min: 1, max: 100 }),
        z: rayCoordinate,
      }),
      fc.integer({ min: 0, max: 100 }),
      fc.boolean(),
      (head, direction, t, downward) => {
        const dir = { ...direction, y: direction.y * (downward ? -1 : 1) };
        const planeY = head.y + dir.y * t;
        expect(aimOnPlane(head, dir, planeY)).toEqual({
          x: head.x + dir.x * t,
          y: planeY,
          z: head.z + dir.z * t,
        });
        expect(aimOnPlane(head, { ...dir, y: 0 }, planeY)).toBeUndefined();
        expect(aimOnPlane(head, dir, head.y - dir.y * (t + 1))).toBeUndefined();
      },
    ),
  );
});
