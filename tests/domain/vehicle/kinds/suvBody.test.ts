import fc from "fast-check";
import { expect, it } from "vitest";
import {
  envelopeOf,
  SUV_BODY,
} from "../../../../src/domain/vehicle/kinds/suv/body";
import { SUV_SPEC } from "../../../../src/domain/vehicle/kinds/suv/spec";

it("preserves the SUV envelope from ADRs 0217 and 0218", () => {
  const specFields = {
    carHeight: 2.36,
    bodyFront: 2.68,
    bodyHalfWidth: 1.43,
    footprint: 3.18,
    hitboxFront: 1.34,
    floatDraft: 1.77,
    gearProbeOffset: 1.191111111111111,
    roofTentRoofHeight: 2.3653125,
    roofTentAnchorX: 1.1658106831395347,
    roofTentAnchorZ: -1.0770148982558139,
    roofTentEntranceX: 3.6213106831395345,
    roofTentEntranceZ: -1.4520148982558139,
  };

  expect(envelopeOf(SUV_BODY)).toEqual({ collisionWidth: 2.68, ...specFields });
  expect(SUV_SPEC).toMatchObject(specFields);
});

const extent = fc.integer({ min: 1, max: 128 }).map((pixels) => pixels / 16);
const bodyExtents = fc.record({
  shellFrontReach: extent,
  shellRearReach: extent,
  shellHalfWidth: extent,
  wheelOuterHalfWidth: extent,
  flatTopHeight: extent,
  ribRise: extent,
  hardtopHalfWidth: extent,
  hardtopFrontReach: extent,
  hardtopRearZ: extent,
  cornerClearance: extent,
});

it("rounds the envelope around the body and centers the tent on the hardtop", () => {
  fc.assert(
    fc.property(
      bodyExtents,
      ({ ribRise, hardtopFrontReach, cornerClearance, ...extents }) => {
        // Use the front reach as a bound on the synthetic wheels' reach along z.
        const wheelCorner = Math.hypot(
          extents.wheelOuterHalfWidth,
          extents.shellFrontReach,
        );
        const body = {
          ...extents,
          roofRibHeight: extents.flatTopHeight + ribRise,
          hardtopFrontZ: -hardtopFrontReach,
          farthestCorner:
            Math.max(
              wheelCorner,
              extents.shellRearReach,
              extents.shellHalfWidth,
            ) + cornerClearance,
        };
        const envelope = envelopeOf(body);

        expect(envelope.collisionWidth).toBeGreaterThanOrEqual(
          2 * body.shellHalfWidth,
        );
        expect(envelope.carHeight).toBeLessThanOrEqual(body.flatTopHeight);
        expect(envelope.footprint).toBeGreaterThanOrEqual(
          Math.max(envelope.bodyFront, wheelCorner),
        );
        expect(envelope.roofTentAnchorZ).toBeGreaterThan(body.hardtopFrontZ);
        expect(envelope.roofTentAnchorZ).toBeLessThan(body.hardtopRearZ);
      },
    ),
  );
});
