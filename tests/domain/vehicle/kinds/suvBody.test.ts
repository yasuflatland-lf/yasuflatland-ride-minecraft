import fc from "fast-check";
import { expect, it } from "vitest";
import {
  envelopeOf,
  SUV_BODY,
} from "../../../../src/domain/vehicle/kinds/suv/body";
import { SUV_SPEC } from "../../../../src/domain/vehicle/kinds/suv/spec";

it("preserves the SUV envelope from ADRs 0217 and 0218", () => {
  const specFields = {
    carHeight: 2.38,
    bodyFront: 3.17,
    bodyRear: 3.3,
    bodyHalfWidth: 1.44,
    footprint: 3.89,
    hitboxFront: 1.44,
    floatDraft: 1.785,
    gearProbeOffset: 1.2799999999999998,
    roofTentRoofHeight: 2.46875,
    roofTentAnchorX: 1.078625,
    roofTentAnchorZ: -0.9968750000000001,
    roofTentEntranceX: 3.5341249999999995,
    roofTentEntranceZ: -1.3718750000000002,
  };

  expect(envelopeOf(SUV_BODY)).toEqual({ collisionWidth: 2.88, ...specFields });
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
          farthestFoldedWheelCorner: wheelCorner + cornerClearance,
        };
        const envelope = envelopeOf(body);

        expect(envelope.collisionWidth).toBeGreaterThanOrEqual(
          2 * body.shellHalfWidth,
        );
        expect(envelope.carHeight).toBeLessThanOrEqual(body.flatTopHeight);
        expect(envelope.footprint).toBeGreaterThanOrEqual(
          Math.max(
            envelope.bodyFront,
            envelope.bodyRear,
            body.farthestFoldedWheelCorner,
          ),
        );
        expect(envelope.roofTentAnchorZ).toBeGreaterThan(body.hardtopFrontZ);
        expect(envelope.roofTentAnchorZ).toBeLessThan(body.hardtopRearZ);
      },
    ),
  );
});
