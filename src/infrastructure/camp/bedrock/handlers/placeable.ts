import type { Entity, Player } from "@minecraft/server";
import type { BlockFace } from "../../../../domain/shared/blockFace";
import type { Cell } from "../../../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../../../domain/shared/ids";
import type { TickScopedSet } from "../../../../domain/shared/tickScoped";
import { subscribeGearHits } from "../../../shared/gear/gearHits";
import {
  type ItemOnBlock,
  subscribeItemOnBlock,
} from "../../../shared/gear/placeable";

export type PlaceContext = Omit<ItemOnBlock<string>, "kind" | "face">;

export type HitContext = {
  entity: Entity;
  attacker: Player;
  player: PlayerId;
  tick: number;
};

export function registerPlaceableEntity(opts: {
  itemId: string;
  entityTypeIds: ReadonlySet<string>;
  canUseBlock(dimension: DimensionId, block: Cell, face: BlockFace): boolean;
  place(ctx: PlaceContext): void;
  hit(ctx: HitContext): void;
  placements?: TickScopedSet<PlayerId>;
}): void {
  subscribeItemOnBlock({
    kindOf: (itemId) => (itemId === opts.itemId ? itemId : undefined),
    accept: opts.canUseBlock,
    placements: opts.placements,
    place: ({ kind: _kind, face: _face, ...ctx }) => opts.place(ctx),
  });
  subscribeGearHits<Entity>({
    idOf: (entity) =>
      opts.entityTypeIds.has(entity.typeId) ? entity : undefined,
    onHit: ({ id, source, player, tick }) =>
      opts.hit({ entity: id, attacker: source, player, tick }),
    defer: false,
  });
}
