import { world } from "@minecraft/server";
import type {
  StructureCatalog,
  StructureInfo,
} from "../../../application/build/ports/structureCatalog";
import { BUILD_SPEC } from "../../../domain/build/spec";
import { structureHandle } from "../../../domain/build/structure/handle";

export class BedrockStructureCatalog implements StructureCatalog {
  find(input: string): StructureInfo | undefined {
    const name = input.trim();
    if (
      !name ||
      name.length > BUILD_SPEC.placerNameMaxLength ||
      name.startsWith("yasu_build:") ||
      name.startsWith("yasu_ride:")
    )
      return undefined;
    try {
      const structure = world.structureManager.get(name);
      return (
        structure && {
          name: structureHandle(structure.id),
          size: structure.size,
        }
      );
    } catch {
      return undefined;
    }
  }
}
