/** SUV model extents in blocks (ADR 0217). */
export interface SuvBody {
  readonly shellFrontReach: number;
  readonly shellRearReach: number;
  readonly shellHalfWidth: number;
  readonly wheelOuterHalfWidth: number;
  readonly flatTopHeight: number;
  readonly roofRibHeight: number;
  readonly hardtopHalfWidth: number;
  // Ordered bounds in the tent profile's z coordinates.
  readonly hardtopFrontZ: number;
  readonly hardtopRearZ: number;
  readonly farthestCorner: number;
}

export const SUV_BODY: SuvBody = Object.freeze({
  shellFrontReach: 2.6795230741279377,
  shellRearReach: 3.1039754042514374,
  shellHalfWidth: 1.3365900807841251,
  wheelOuterHalfWidth: 1.4253185183503125,
  flatTopHeight: 2.360728561046512,
  roofRibHeight: 2.3653125,
  hardtopHalfWidth: 0.8021893168604651,
  hardtopFrontZ: -2.3834375,
  hardtopRearZ: 0.2294077034883721,
  farthestCorner: 3.1754873911951975,
});

export interface SuvEnvelope {
  readonly collisionWidth: number;
  readonly carHeight: number;
  readonly bodyFront: number;
  readonly bodyHalfWidth: number;
  readonly footprint: number;
  readonly hitboxFront: number;
  readonly floatDraft: number;
  readonly gearProbeOffset: number;
  readonly roofTentRoofHeight: number;
  readonly roofTentAnchorX: number;
  readonly roofTentAnchorZ: number;
  readonly roofTentEntranceX: number;
  readonly roofTentEntranceZ: number;
}

// The tent owns its platform size independently of the host body.
const ROOF_TENT_SHELL_HALF_WIDTH = 1.968;

const roundUp2 = (extent: number): number => Math.ceil(extent * 100) / 100;

export function envelopeOf(body: SuvBody): SuvEnvelope {
  const hitboxFront = roundUp2(body.shellHalfWidth);
  const carHeight = Math.floor(body.flatTopHeight * 100) / 100;
  // Align the platform's right edge with the hardtop and center it along z.
  const roofTentAnchorX = ROOF_TENT_SHELL_HALF_WIDTH - body.hardtopHalfWidth;
  const roofTentAnchorZ = (body.hardtopFrontZ + body.hardtopRearZ) / 2;
  return {
    collisionWidth: 2 * hitboxFront,
    carHeight,
    bodyFront: roundUp2(body.shellFrontReach),
    bodyHalfWidth: roundUp2(
      Math.max(body.shellHalfWidth, body.wheelOuterHalfWidth),
    ),
    footprint: roundUp2(body.farthestCorner),
    hitboxFront,
    floatDraft: 0.75 * carHeight,
    gearProbeOffset: hitboxFront * (1 - 0.1 / 0.9),
    roofTentRoofHeight: body.roofRibHeight,
    roofTentAnchorX,
    roofTentAnchorZ,
    // Profile x points left; the ladder foot includes its pivot and outward run.
    roofTentEntranceX:
      roofTentAnchorX + ROOF_TENT_SHELL_HALF_WIDTH + (0.5 + 7.3) / 16,
    roofTentEntranceZ: roofTentAnchorZ - 6 / 16,
  };
}
