// Applies camera and status effects to vehicle riders (ADR 0012).

import type { Player } from "@minecraft/server";
import type { RiderEffectWorld } from "../../../application/vehicle/ports/drive";
import type { PlayerId } from "../../../domain/shared/ids";
import type { Ticks } from "../../../domain/shared/ticks";
import type { ChaseCamera } from "../../../domain/vehicle/profile";
import type { RiderProtection } from "../../../domain/vehicle/riderProtection";
import { SPEC } from "../../../domain/vehicle/spec";
import type { EntityIndex } from "./entityIndex";
import { CHASE_CAMERAS } from "./identifiers";

interface EffectGrant {
  effect: string;
  amplifier: number;
  duration: Ticks;
}

const PROTECTION_GRANTS: Readonly<Record<RiderProtection, EffectGrant>> = {
  fire: {
    effect: "fire_resistance",
    amplifier: 0,
    duration: SPEC.fireResistanceTicks,
  },
  damage: {
    effect: "resistance",
    amplifier: 4,
    duration: SPEC.damageResistanceTicks,
  },
};

export class BedrockRiderEffects implements RiderEffectWorld {
  constructor(private readonly index: Pick<EntityIndex, "player">) {}

  setChaseCamera(playerId: PlayerId, chase: ChaseCamera | undefined): void {
    const camera = this.index.player(playerId)?.camera;
    if (!camera) return;
    if (chase) camera.setCamera(CHASE_CAMERAS[chase]);
    else camera.clear();
  }

  giveWaterBreathing(playerId: PlayerId, duration: Ticks): void {
    this.index.player(playerId)?.addEffect("water_breathing", duration, {
      showParticles: false,
    });
  }

  protect(playerId: PlayerId, protection: RiderProtection): void {
    const player = this.index.player(playerId);
    if (!player) return;
    this.refresh(player, PROTECTION_GRANTS[protection]);
    if (protection === "fire") player.extinguishFire(false);
  }

  private refresh(player: Player, grant: EffectGrant): void {
    const effect = player.getEffect(grant.effect);
    // addEffect can update an existing effect. Only refresh shorter, finite effects at our level.
    if (
      !effect ||
      (effect.amplifier === grant.amplifier &&
        effect.duration > 0 &&
        effect.duration < grant.duration)
    ) {
      player.addEffect(grant.effect, grant.duration, {
        amplifier: grant.amplifier,
        showParticles: false,
      });
    }
  }
}
