import { type Entity, type Player, world } from "@minecraft/server";
import type {
  GhostPlacement,
  GhostStatus,
  Ghosts,
} from "../../../application/build/ports/ghosts";
import { GHOST_LOOKS } from "../../../domain/build/ghost/look";
import { GHOST_SHAPES } from "../../../domain/build/ghost/shape";
import { turnBetween } from "../../../domain/build/rotation/facing";
import { BUILD_SPEC } from "../../../domain/build/spec";
import type { PlayerId } from "../../../domain/shared/ids";
import { dimensionById } from "../../shared/engine/dimensions";
import {
  entityOfType,
  removeIfLoaded,
  removeUnowned,
  spawnWithRollback,
} from "../../shared/engine/entities";
import { playerById } from "../../shared/engine/players";
import { buildId, GHOST_BLOCK_TYPE } from "../identifiers";

interface Preview {
  placement: GhostPlacement;
  next: number;
  ids: Set<string>;
}

export class BedrockGhosts implements Ghosts {
  private readonly previews = new Map<PlayerId, Preview>();

  show(playerId: PlayerId, placement: GhostPlacement): GhostStatus {
    const current = this.previews.get(playerId);
    if (current?.placement === placement) {
      if (current.next < placement.blocks.length) return "spawning";
      return current.ids.size === current.next ? "whole" : "partial";
    }
    this.hide(playerId);
    // Reserve pending blocks too, even before the next tick.
    let required = placement.blocks.length;
    for (const { ids, placement, next } of this.previews.values()) {
      required += ids.size + placement.blocks.length - next;
    }
    if (required > BUILD_SPEC.ghostLimit) return "refused";
    this.previews.set(playerId, { placement, next: 0, ids: new Set() });
    return placement.blocks.length ? "spawning" : "whole";
  }

  step(): void {
    let remaining: number = BUILD_SPEC.ghostSpawnsPerTick;
    for (const [playerId, preview] of this.previews) {
      const { blocks, dimensionId } = preview.placement;
      if (preview.next === blocks.length) continue;
      const player = playerById(playerId);
      const dimension = dimensionById(dimensionId);
      while (preview.next < blocks.length) {
        if (remaining === 0) return;
        remaining--;
        const block = blocks[preview.next++];
        if (!block || !player || !dimension) continue;
        const { x, y, z } = block.cell;
        const entity = spawnWithRollback(
          dimension,
          GHOST_BLOCK_TYPE,
          { x: x + 0.5, y: y + 0.0025, z: z + 0.5 },
          turnBetween("south", block.side) * 90,
          (entity) => {
            entity.setProperty(
              buildId("look"),
              GHOST_LOOKS.indexOf(block.look),
            );
            entity.setProperty(
              buildId("shape"),
              GHOST_SHAPES.indexOf(block.shape),
            );
            this.showToOwner(player, entity);
          },
        );
        if (entity) preview.ids.add(entity.id);
      }
    }
  }

  private showToOwner(player: Player, entity: Entity): void {
    player.setPropertyOverrideForEntity(entity, buildId("visible"), true);
  }

  loadedCount(playerId: PlayerId): number {
    let count = 0;
    for (const id of this.previews.get(playerId)?.ids ?? []) {
      try {
        if (entityOfType(world, id, GHOST_BLOCK_TYPE)) count++;
      } catch {
        // A chunk can unload before the entity lookup.
      }
    }
    return count;
  }

  hide(playerId: PlayerId): void {
    const preview = this.previews.get(playerId);
    if (!preview) return;
    this.previews.delete(playerId);
    for (const id of preview.ids) {
      try {
        const entity = entityOfType(world, id, GHOST_BLOCK_TYPE);
        if (entity) removeIfLoaded(entity);
      } catch {
        // An unloaded ghost is now unowned and will be removed on load.
      }
    }
  }

  private owned(id: string): boolean {
    for (const preview of this.previews.values()) {
      if (preview.ids.has(id)) return true;
    }
    return false;
  }

  sweep(): void {
    removeUnowned(GHOST_BLOCK_TYPE, (id) => this.owned(id));
  }

  removeIfOrphan(entity: Entity): void {
    if (entity.typeId === GHOST_BLOCK_TYPE && !this.owned(entity.id))
      removeIfLoaded(entity);
  }
}
