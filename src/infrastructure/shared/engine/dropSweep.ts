import {
  type Entity,
  EntityInitializationCause,
  world,
} from "@minecraft/server";
import {
  type ClearedBox,
  dropsFrom,
  isExpired,
} from "../../../domain/shared/clearedBox";
import type { Vec3 } from "../../../domain/shared/vec";

export class DropSweep {
  private fills: ClearedBox[] = [];
  constructor(private readonly now: () => number) {}

  /** Remember a changed box (max exclusive) so we can sweep items the change knocks off. */
  record(dimensionId: string, min: Vec3, max: Vec3): void {
    const tick = this.now();
    this.prune(tick);
    this.fills.push({ dimensionId, min, max, tick });
  }

  /**
   * Remove the entity and return true if it is an item dropped by a recorded
   * box, such as a torch knocked off by a fill (ADR 0137).
   */
  sweep(entity: Entity): boolean {
    const tick = this.now();
    this.prune(tick);
    if (
      !entity.isValid ||
      entity.typeId !== "minecraft:item" ||
      !this.fills.length
    )
      return false;
    const spawn = {
      dimensionId: entity.dimension.id,
      at: entity.location,
      tick,
    };
    if (!this.fills.some((box) => dropsFrom(box, spawn))) return false;
    entity.remove();
    return true;
  }

  private prune(now: number): void {
    this.fills = this.fills.filter((box) => !isExpired(box, now));
  }
}

export function registerDropSweep(sweep: (entity: Entity) => void): void {
  world.afterEvents.entitySpawn.subscribe((ev) => {
    if (ev.cause !== EntityInitializationCause.Loaded) sweep(ev.entity);
  });
}
