import * as fc from "fast-check";
import { expect, it } from "vitest";
import { parseCell } from "../../src/domain/shared/cells";
import { normalizeYaw } from "../../src/domain/shared/vec";
import {
  blockCoordinate,
  cellIn,
  normalizedYaw,
  point2In,
  position,
  quarterYaw,
  WORLD_EDGE,
  WORLD_Y,
  yaw,
} from "./arbitraries";

const spans = fc.integer({ min: 0, max: WORLD_EDGE });

it("keeps block coordinates integral and inside the requested span", async () => {
  await fc.assert(
    fc.property(
      spans.chain((span) => fc.tuple(fc.constant(span), blockCoordinate(span))),
      ([span, value]) => {
        expect(Number.isInteger(value)).toBe(true);
        expect(Math.abs(value)).toBeLessThanOrEqual(span);
      },
    ),
  );
});

it("generates valid cells with world heights for wide spans", async () => {
  await fc.assert(
    fc.property(
      spans.chain((span) => fc.tuple(fc.constant(span), cellIn(span))),
      ([span, value]) => {
        expect(parseCell(value)).toEqual(value);
        expect(Math.abs(value.x)).toBeLessThanOrEqual(span);
        expect(Math.abs(value.z)).toBeLessThanOrEqual(span);
        if (span > WORLD_Y.max) {
          expect(value.y).toBeGreaterThanOrEqual(WORLD_Y.min);
          expect(value.y).toBeLessThanOrEqual(WORLD_Y.max);
        } else {
          expect(Math.abs(value.y)).toBeLessThanOrEqual(span);
        }
      },
    ),
  );
});

it("keeps positions inside the world and horizontal points inside their span", async () => {
  await fc.assert(
    fc.property(position, point2In(10), (v, p) => {
      expect(Math.abs(v.x)).toBeLessThanOrEqual(WORLD_EDGE);
      expect(Math.abs(v.z)).toBeLessThanOrEqual(WORLD_EDGE);
      expect(v.y).toBeGreaterThanOrEqual(WORLD_Y.min);
      expect(v.y).toBeLessThanOrEqual(WORLD_Y.max);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(10);
      expect(Math.abs(p.z)).toBeLessThanOrEqual(10);
    }),
  );
});

it("generates finite yaw that wraps into the normalized range", async () => {
  await fc.assert(
    fc.property(yaw, normalizedYaw, (angle, normalized) => {
      expect(Number.isFinite(angle)).toBe(true);
      expect(Math.abs(angle)).toBeLessThanOrEqual(1e6);
      expect(Math.abs(normalizeYaw(angle))).toBeLessThanOrEqual(180);
      expect(Math.abs(normalized)).toBeLessThanOrEqual(180);
    }),
  );
});

it("samples both world edges", async () => {
  const values = await fc.sample(blockCoordinate(), {
    seed: 3228,
    numRuns: 2000,
  });
  expect(values).toContain(-WORLD_EDGE);
  expect(values).toContain(WORLD_EDGE);
});

it("samples unnormalized yaw and all four quarter turns", async () => {
  const options = { seed: 3228, numRuns: 2000 };
  const angles = await fc.sample(yaw, options);
  const turns = await fc.sample(quarterYaw, options);
  expect(angles.some((angle) => Math.abs(angle) > 180)).toBe(true);
  expect(new Set(turns)).toEqual(new Set([0, 90, 180, 270]));
});
