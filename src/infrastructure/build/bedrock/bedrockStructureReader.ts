import { world } from "@minecraft/server";
import type { StructureReader } from "../../../application/build/ports/structureReader";

export const bedrockStructureReader: StructureReader = {
  open(handle) {
    try {
      const structure = world.structureManager.get(handle);
      if (!structure) return undefined;
      return {
        size: structure.size,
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
