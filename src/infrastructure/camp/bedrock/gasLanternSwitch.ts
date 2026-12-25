import { system } from "@minecraft/server";
import type { SwitchGasLantern } from "../../../application/camp/switchGasLantern";
import { asGasLanternId } from "../../../domain/camp/gasLantern";
import type { SwitchTarget } from "../../shared/switches/switchRouter";
import { GAS_LANTERN_TYPE } from "../identifiers";

export function gasLanternSwitchTarget(
  switchLantern: SwitchGasLantern,
): SwitchTarget {
  return {
    claimsItemUse: () => false,
    claimsBlockPress: () => false,
    claimsEntityPress: (_, target) => target.typeId === GAS_LANTERN_TYPE,
    switchFor: (_, pressed) => {
      if (pressed?.isValid && pressed.typeId === GAS_LANTERN_TYPE)
        switchLantern.execute(asGasLanternId(pressed.id), system.currentTick);
    },
  };
}
