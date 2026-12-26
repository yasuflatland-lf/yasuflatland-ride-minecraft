import { world } from "@minecraft/server";
import type { StructureReader } from "../../../application/build/ports/structureReader";
import { stateOfPermutation } from "./blockStates";

export const bedrockStructureReader: StructureReader = {
  open(handle) {
    try {
      const structure = world.structureManager.get(handle);
      if (!structure) return undefined;
      return {
        size: structure.size,
        stateAt(cell) {
          try {
            const permutation = structure.getBlockPermutation(cell);
            return permutation && stateOfPermutation(permutation);
          } catch {
            return undefined;
          }
        },
        typeAt(cell) {
          try {
            return structure.getBlockPermutation(cell)?.type.id;
          } catch {
            return undefined;
          }
        },
      };
    } catch {
      return undefined;
    }
  },
};
