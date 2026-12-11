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
  // Bank can rotate this full distance from the roll pivot into the horizontal plane.
  readonly farthestFoldedWheelCorner: number;
}

export const SUV_BODY: SuvBody = Object.freeze({
  shellFrontReach: 3.160625047110188,
  shellRearReach: 3.2925,
  shellHalfWidth: 1.4338744858840669,
  wheelOuterHalfWidth: 1.36875,
  flatTopHeight: 2.3864937696748862,
  roofRibHeight: 2.46875,
  hardtopHalfWidth: 0.889375,
  hardtopFrontZ: -2.66875,
  hardtopRearZ: 0.675,
  farthestCorner: 3.5003252579444117,
  farthestFoldedWheelCorner: 3.88906347268883,
});

export interface SuvEnvelope {
  readonly collisionWidth: number;
  readonly carHeight: number;
  readonly bodyFront: number;
  readonly bodyRear: number;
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
    bodyRear: roundUp2(body.shellRearReach),
    bodyHalfWidth: roundUp2(
      Math.max(body.shellHalfWidth, body.wheelOuterHalfWidth),
    ),
    footprint: roundUp2(
      Math.max(body.farthestCorner, body.farthestFoldedWheelCorner),
    ),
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
