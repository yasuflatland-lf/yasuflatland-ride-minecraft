import { world } from "@minecraft/server";
import type { PlacerMemory } from "../../../application/build/ports/placerMemory";
import {
  decodePlacerMemory,
  EMPTY_PLACER_MEMORY,
  encodePlacerMemory,
  type Placement,
  type PlacerMemoryState,
  placementOf,
  withPlacement,
} from "../../../domain/build/placer/memory";
import type { StructureHandle } from "../../../domain/build/structure/handle";
import { buildId } from "../identifiers";

const key = buildId("placer_memory");

export class DynamicPropertyPlacerMemory implements PlacerMemory {
  private cache?: PlacerMemoryState;
  private readonly warned = new Set<string>();

  private warn(operation: string, error: unknown) {
    if (this.warned.has(operation)) return;
    this.warned.add(operation);
    console.warn(`Failed to ${operation} ${key}: ${error}`);
  }

  private state(): PlacerMemoryState {
    if (!this.cache) {
      try {
        this.cache = decodePlacerMemory(world.getDynamicProperty(key));
      } catch (error) {
        this.warn("read", error);
        this.cache = EMPTY_PLACER_MEMORY;
      }
    }
    return this.cache;
  }

  placementOf(name: StructureHandle): Placement {
    return placementOf(this.state(), name);
  }

  remember(name: StructureHandle, placement: Placement): void {
    this.cache = withPlacement(this.state(), name, placement);
    try {
      world.setDynamicProperty(key, encodePlacerMemory(this.cache));
    } catch (error) {
      this.warn("write", error);
    }
  }
}
