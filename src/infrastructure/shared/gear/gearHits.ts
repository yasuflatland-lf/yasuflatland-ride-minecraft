import {
  type Block,
  type Entity,
  GameMode,
  Player,
  system,
  world,
} from "@minecraft/server";
import { type Cell, cellOf } from "../../../domain/shared/cells";
import {
  asDimensionId,
  asPlayerId,
  type DimensionId,
  type PlayerId,
} from "../../../domain/shared/ids";
import type { Paint } from "../../../domain/shared/paint";
import { TickScopedSet } from "../../../domain/shared/tickScoped";
import { heldDye } from "../dyes";

interface GearHit<Id> {
  id: Id;
  source: Player;
  player: PlayerId;
  tick: number;
}

export function subscribeGearHits<Id>(opts: {
  idOf(entity: Entity): Id | undefined;
  ownerOfBlock?(
    dimension: DimensionId,
    cell: Cell,
    typeId: string,
  ): Id | undefined;
  onDye?(cmd: GearHit<Id> & { paint: Paint }): void;
  onHit(cmd: GearHit<Id>): void;
  defer: boolean;
}): void {
  const hits = new TickScopedSet<PlayerId>();
  const dyes = new TickScopedSet<PlayerId>();

  function hit(
    player: Player,
    id: Id | undefined,
    defer: boolean,
    present: () => boolean,
  ) {
    if (id === undefined) return;
    const paint = heldDye(player);
    if (paint !== undefined && !opts.onDye) return;

    const cmd = {
      id,
      source: player,
      player: asPlayerId(player.id),
      tick: system.currentTick,
    };
    // One Creative swing may also hit the block. A dye swing has its own
    // slot so it cannot suppress a recovery hit in the same tick.
    const swings = paint === undefined ? hits : dyes;
    if (!swings.add(cmd.tick, cmd.player)) return;
    const dispatch = () => {
      // Queued hits from the same tick could otherwise count against an already dismantled tent (FB-5).
      if (!player.isValid || !present()) return;
      if (paint !== undefined) opts.onDye?.({ ...cmd, paint });
      else opts.onHit(cmd);
    };
    if (defer) system.run(dispatch);
    else dispatch();
  }

  world.afterEvents.entityHitEntity.subscribe(
    ({ damagingEntity, hitEntity }) => {
      if (damagingEntity instanceof Player)
        hit(
          damagingEntity,
          opts.idOf(hitEntity),
          opts.defer,
          () => hitEntity.isValid,
        );
    },
  );

  const owner = opts.ownerOfBlock;
  if (!owner) return;
  const hitBlock = (player: Player, block: Block, defer: boolean) => {
    const dimension = asDimensionId(block.dimension.id);
    const cell = cellOf(block.location);
    const typeId = block.typeId;
    const lookup = () => owner(dimension, cell, typeId);
    hit(player, lookup(), defer, () => lookup() !== undefined);
  };
  world.afterEvents.entityHitBlock.subscribe(
    ({ damagingEntity, hitBlock: block }) => {
      if (damagingEntity instanceof Player)
        hitBlock(damagingEntity, block, opts.defer);
    },
  );
  // The laid-block guard cancels the break. A before-event must always defer writes.
  world.beforeEvents.playerBreakBlock.subscribe(({ player, block }) => {
    if (player.getGameMode() === GameMode.Creative)
      hitBlock(player, block, true);
  });
}
