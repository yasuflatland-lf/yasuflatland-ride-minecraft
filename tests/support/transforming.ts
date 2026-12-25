import { SUV_SPEC } from "../../src/domain/vehicle/kinds/suv/spec";
import type { BankSpec } from "../../src/domain/vehicle/motion/bank";
import { submergePolicy } from "../../src/domain/vehicle/motion/water";

export function testBank(maxBank: number): BankSpec {
  return {
    maxBank,
    bankRate: SUV_SPEC.bankRate,
    bankEasing: "smooth",
    bankSink: SUV_SPEC.bankSink,
  };
}

export function testSubmergePolicy(
  spec: Pick<
    typeof SUV_SPEC,
    "waterDrag" | "maxWaterSpeed" | "submarineStepProbeDrop"
  > = SUV_SPEC,
) {
  return submergePolicy({
    water: { drag: spec.waterDrag, maxSpeed: spec.maxWaterSpeed },
    stepProbeDrop: spec.submarineStepProbeDrop,
  });
}
