import { world } from "@minecraft/server";
import type { StructureCatalog } from "../../../application/build/ports/structureCatalog";
import { BUILD_SPEC } from "../../../domain/build/spec";
import { structureHandle } from "../../../domain/build/structure/handle";
import type { StructureInfo } from "../../../domain/build/structure/info";

export class BedrockStructureCatalog implements StructureCatalog {
  list(): StructureInfo[] {
    const ids = new Set<string>();
    for (const source of [
      "getWorldStructureIds",
      "getPackStructureIds",
    ] as const) {
      try {
        // The 2.2.0 declarations only guarantee the world list.
        const manager: {
          getWorldStructureIds(): string[];
          getPackStructureIds?(): string[];
        } = world.structureManager;
        for (const id of manager[source]?.() ?? []) ids.add(id);
      } catch {
        // Keep the other source available if one enumeration fails.
      }
    }
    const entries: StructureInfo[] = [];
    for (const id of [...ids].sort()) {
      const info = this.find(id);
      if (info) entries.push(info);
    }
    return entries;
  }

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
