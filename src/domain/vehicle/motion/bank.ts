// Banking into turns in flight, like an airplane (ADR 0026), and under water (ADR 0044).
import { approach, clamp } from "../../shared/vec";
import { MOTION } from "./constants";
import type { Form } from "./forms";

/** `constant` moves the bank angle by `bankRate` degrees every tick. */
type BankEasing = "constant" | "smooth";

export interface BankSpec {
  /** Positive in degrees. Kinds that stay level omit the bank part. */
  readonly maxBank: number;
  readonly bankRate: number;
  readonly bankEasing: BankEasing;
  readonly bankSink: number;
}

/**
 * Next bank angle in degrees; positive lowers the right side. In flight and
 * under water the target follows how fast the heading turns, so a turn at the
 * full `turnRate` banks fully whatever the speed or direction of travel. In
 * every other form the target is level. Easing is selected per kind (ADR 0213).
 */
export function stepBank(
  prev: number,
  turn: number | undefined,
  form: Form,
  spec: BankSpec | undefined,
): number {
  if (!spec) return 0;
  const target =
    (form === "hover" || form === "submarine") && turn !== undefined
      ? clamp(turn, -1, 1) * spec.maxBank
      : 0;
  switch (spec.bankEasing) {
    case "constant":
      return approach(prev, target, spec.bankRate);
    case "smooth":
      return smoothBank(prev, target, spec);
  }
}

/**
 * Bell-shaped step that eases away from level and into the target, with a
 * positive floor so a steady target is reached exactly (ADR 0213).
 */
function smoothBank(prev: number, target: number, spec: BankSpec): number {
  const tuning = MOTION.bankSmooth;
  const fraction = clamp(Math.abs(prev) / spec.maxBank, 0, 1);
  const bell = 4 * fraction * (1 - fraction);
  const distance = Math.abs(target - prev);
  const step = Math.max(
    tuning.minStep,
    Math.min(
      spec.bankRate * (tuning.baseRateScale + tuning.bellRateScale * bell),
      distance * tuning.easeOutFraction,
    ),
  );
  if (distance <= step) return target === 0 ? 0 : target;
  return approach(prev, target, step);
}

/** Altitude lost per tick while flying banked, in proportion to the bank angle. */
export function bankSink(
  form: Form,
  bank: number,
  spec: BankSpec | undefined,
): number {
  if (form !== "hover" || !spec) return 0;
  return (Math.abs(bank) / spec.maxBank) * spec.bankSink;
}
