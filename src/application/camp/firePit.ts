import {
  canFoldFirePit,
  canToggleFirePit,
  type FirePitId,
} from "../../domain/camp/firePit";
import { FIRE_PIT_SPEC } from "../../domain/camp/spec";
import type { BlockFace } from "../../domain/shared/blockFace";
import type { Cell } from "../../domain/shared/cells";
import type { DimensionId, PlayerId } from "../../domain/shared/ids";
import { gearTakeBack } from "../shared/gearTakeBack";
import { canUseBlockTop, placeOnGround } from "../shared/groundPlacement";
import type { FirePitWorld } from "./ports/firePit";

export class FirePitActions {
  private readonly takeBack;

  constructor(private readonly world: FirePitWorld) {
    this.takeBack = gearTakeBack<FirePitId, PlayerId | undefined, "covered">({
      rule: FIRE_PIT_SPEC.recovery,
      returns: world,
      remove: (id) => this.world.removeFirePit(id),
      showHitsLeft: (_id, player, left) =>
        this.world.showHitsLeft(player, left),
      refusal: (id) =>
        canFoldFirePit(this.world.isCovered(id)) ? undefined : "covered",
      showRefusal: (player) => this.world.showCoveredHint(player),
    });
  }

  canUseBlock(dimension: DimensionId, block: Cell, face: BlockFace): boolean {
    return canUseBlockTop(this.world, dimension, block, face);
  }

  place(cmd: {
    player?: PlayerId;
    dimension: DimensionId;
    block: Cell;
    yaw: number;
    slot: number;
  }): boolean {
    return placeOnGround(this.world, FIRE_PIT_SPEC, cmd, {
      isNear: this.world.hasFirePitNear.bind(this.world),
      spawn: this.world.spawnFirePit.bind(this.world),
    });
  }

  toggle(
    id: FirePitId,
    player: PlayerId | undefined,
    holdsIgniter: boolean,
    slot: number,
  ): boolean {
    const lit = this.world.isLit(id);
    if (!canToggleFirePit(lit, holdsIgniter)) return false;
    this.world.setLit(id, !lit);
    if (!lit && player && !this.world.isCreative(player))
      this.world.wearFlintAndSteel(player, slot);
    return true;
  }

  hit(id: FirePitId, player: PlayerId | undefined, tick: number): boolean {
    return this.takeBack.hit(id, tick, player) === "taken";
  }
}
