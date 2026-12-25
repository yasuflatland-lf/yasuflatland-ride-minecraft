import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { forward, rightOf } from "../../../src/domain/shared/vec";
import { VEHICLE_KINDS } from "../../../src/domain/vehicle/kind";
import { BULLDOZER_WIDE_BLADE } from "../../../src/domain/vehicle/kinds/bulldozer/spec";
import {
  CONTACT_QUERY_RADIUS,
  profileOf,
} from "../../../src/domain/vehicle/kinds/index";
import { SUV_SPEC } from "../../../src/domain/vehicle/kinds/suv/spec";
import {
  ramHalfWidthLimit,
  type VehicleProfile,
} from "../../../src/domain/vehicle/profile";
import { selectHits } from "../../../src/domain/vehicle/ram";
import { ramQueryRadius } from "../../../src/domain/vehicle/ramQuery";
import { SPEC } from "../../../src/domain/vehicle/spec";

// Mixes in the exact bounds so the far corners, where the sphere is tightest, are drawn often.
const within = (min: number, max: number) =>
  fc.oneof(fc.constantFrom(min, max), fc.double({ min, max, noNaN: true }));

function offsetAt(yawDeg: number, ahead: number, side: number, dy: number) {
  const f = forward(yawDeg);
  const r = rightOf(f);
  return {
    f,
    offset: {
      x: f.x * ahead + r.x * side,
      y: dy,
      z: f.z * ahead + r.z * side,
    },
  };
}

const kindTarget = fc
  .tuple(fc.constantFrom(...VEHICLE_KINDS), fc.boolean())
  .chain(([kind, reversing]) => {
    const body = profileOf(kind).body;
    const reach = (reversing ? body.rear : body.front) + SPEC.targetHalfWidth;
    const halfWidth = body.halfWidth + SPEC.targetHalfWidth;
    // Rotating a corner and projecting it back can round it outside the box.
    const inset = 1e-9;
    return fc.record({
      body: fc.constant(body),
      reversing: fc.constant(reversing),
      ahead: within(inset, reach - inset),
      side: within(-halfWidth + inset, halfWidth - inset),
    });
  });

describe("CONTACT_QUERY_RADIUS", () => {
  it("hits a target inside the contact volume exactly once and contains it", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: -180, max: 180, noNaN: true }),
        kindTarget,
        within(SPEC.ramMinDy, SPEC.ramMaxDy),
        (yawDeg, { body, reversing, ahead, side }, dy) => {
          const speed = reversing ? -SUV_SPEC.maxReverse : SUV_SPEC.maxSpeed;
          const { f, offset } = offsetAt(
            yawDeg,
            reversing ? -ahead : ahead,
            side,
            dy,
          );
          const hits = selectHits(
            f,
            speed,
            [{ id: "t", offset }],
            () => true,
            body,
            SUV_SPEC.ramMinReverseSpeed,
          );
          expect(hits).toHaveLength(1);
          expect(Math.hypot(offset.x, offset.y, offset.z)).toBeLessThanOrEqual(
            CONTACT_QUERY_RADIUS + 1e-9,
          );
        },
      ),
      { numRuns: 2000 },
    );
  });
});

const height = Math.max(Math.abs(SPEC.ramMinDy), Math.abs(SPEC.ramMaxDy));

function cornerReach(reach: number, halfWidth: number): number {
  return Math.hypot(
    reach + SPEC.targetHalfWidth,
    halfWidth + SPEC.targetHalfWidth,
    height,
  );
}

function withoutCaps(profiles: readonly VehicleProfile[]): VehicleProfile[] {
  return profiles.map((profile) => ({
    ...profile,
    maxRamHalfWidth: undefined,
  }));
}

const profileArb = fc
  .record({
    kind: fc.constantFrom(...VEHICLE_KINDS),
    front: within(0, 20),
    rear: within(0, 20),
    halfWidth: within(0, 20),
    maxRamHalfWidth: fc.option(within(0, 40), { nil: undefined }),
  })
  .map(({ kind, front, rear, halfWidth, maxRamHalfWidth }) => {
    const base = profileOf(kind);
    return {
      ...base,
      body: { ...base.body, front, rear, halfWidth },
      maxRamHalfWidth,
    };
  });

describe("ramQueryRadius", () => {
  const profilesArb = fc.array(profileArb, { minLength: 1, maxLength: 10 });

  it("reaches every profile's forward and reverse corners at its ram half width limit", async () => {
    await fc.assert(
      fc.property(profilesArb, (profiles) => {
        const radius = ramQueryRadius(profiles);
        for (const profile of profiles) {
          const halfWidth = ramHalfWidthLimit(profile);
          expect(radius).toBeGreaterThanOrEqual(
            cornerReach(profile.body.front, halfWidth),
          );
          expect(radius).toBeGreaterThanOrEqual(
            cornerReach(profile.body.rear, halfWidth),
          );
        }
      }),
    );
  });

  it("adding a cap never shrinks the query radius", async () => {
    await fc.assert(
      fc.property(profilesArb, (profiles) => {
        expect(ramQueryRadius(profiles)).toBeGreaterThanOrEqual(
          ramQueryRadius(withoutCaps(profiles)),
        );
      }),
    );
  });

  it("without caps reaches exactly the farthest body corner", async () => {
    await fc.assert(
      fc.property(profilesArb, (profiles) => {
        const uncapped = withoutCaps(profiles);
        expect(ramQueryRadius(uncapped)).toBe(
          Math.max(
            ...uncapped.flatMap(({ body }) => [
              cornerReach(body.front, body.halfWidth),
              cornerReach(body.rear, body.halfWidth),
            ]),
          ),
        );
      }),
    );
  });
});

it("reaches the wide bulldozer ram corner", () => {
  expect(CONTACT_QUERY_RADIUS).toBeGreaterThanOrEqual(
    cornerReach(
      profileOf("bulldozer").body.front,
      BULLDOZER_WIDE_BLADE.halfWidth,
    ),
  );
});

it("covers the farthest expanded corner of each repelling profile", () => {
  for (const kind of ["suv", "camper", "bulldozer"] as const) {
    const profile = profileOf(kind);
    expect(CONTACT_QUERY_RADIUS).toBeGreaterThanOrEqual(
      Math.hypot(
        Math.max(profile.body.front, profile.body.rear) + SPEC.repelMargin,
        ramHalfWidthLimit(profile) + SPEC.repelMargin,
        height,
      ),
    );
  }
});
