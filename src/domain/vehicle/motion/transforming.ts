import type { Ticks } from "../../shared/ticks";
import type { BankSpec } from "./bank";
import type { BoostRule } from "./boost";
import type { Form } from "./forms";
import type { Medium } from "./motion";
import type { WaterPolicy } from "./water";

interface CoreTuning {
  /** Body height in blocks; the vehicle counts as submerged at this water depth. */
  readonly carHeight: number;
  readonly doubleTapTicks: Ticks;
  readonly takeoffTicks: Ticks;
  readonly takeoffClimb: number;
  readonly landingSink: number;
  readonly maxClimb: number;
  readonly flightVerticalDrag: number;
  readonly waterVerticalDrag: number;
  readonly floatDraft: number;
  readonly floatGain: number;
  readonly surfaceRise: number;
  readonly gearDownHeight: number;
  readonly gearProbeOffset: number;
  /** Blocks from the center to the front edge the step probe uses (ADR 0004). */
  readonly hitboxFront: number;
  /** Side offset of the two outer step-up rays; keep it within the body's half width (ADR 0004). */
  readonly stepLaneOffset: number;
}

interface TransformingParts {
  readonly boost: BoostRule;
  readonly bank?: BankSpec;
  readonly waterPolicy: WaterPolicy;
}

/**
 * Values a transforming drivetrain reads (ADR 0021, 0026, 0032, 0033, 0040, 0044).
 * Each transforming kind builds one from its own spec.
 */
export interface TransformingSpec extends CoreTuning, TransformingParts {
  readonly air: Medium;
}

interface AirTuning {
  readonly maxSpeed: number;
  readonly flightDrag: number;
}

function airOf(spec: AirTuning): Medium {
  return Object.freeze({ drag: spec.flightDrag, maxSpeed: spec.maxSpeed });
}

export function mediumFor(spec: TransformingSpec, form: Form): Medium {
  return form === "submarine" && spec.waterPolicy.kind === "submerge"
    ? spec.waterPolicy.water
    : spec.air;
}

export function transformingSpecOf(
  spec: CoreTuning & AirTuning,
  { boost, bank, waterPolicy }: TransformingParts,
): TransformingSpec {
  return Object.freeze({
    carHeight: spec.carHeight,
    doubleTapTicks: spec.doubleTapTicks,
    takeoffTicks: spec.takeoffTicks,
    takeoffClimb: spec.takeoffClimb,
    landingSink: spec.landingSink,
    maxClimb: spec.maxClimb,
    flightVerticalDrag: spec.flightVerticalDrag,
    waterVerticalDrag: spec.waterVerticalDrag,
    floatDraft: spec.floatDraft,
    floatGain: spec.floatGain,
    surfaceRise: spec.surfaceRise,
    gearDownHeight: spec.gearDownHeight,
    gearProbeOffset: spec.gearProbeOffset,
    hitboxFront: spec.hitboxFront,
    stepLaneOffset: spec.stepLaneOffset,
    air: airOf(spec),
    boost,
    ...(bank && { bank }),
    waterPolicy,
  });
}
