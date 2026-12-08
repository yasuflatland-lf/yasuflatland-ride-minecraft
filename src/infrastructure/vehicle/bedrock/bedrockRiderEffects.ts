// Applies camera and status effects to vehicle riders (ADR 0012).

import type { RiderEffectWorld } from "../../../application/vehicle/ports/drive";
import type { PlayerId } from "../../../domain/shared/ids";
import type { Ticks } from "../../../domain/shared/ticks";
import type { ChaseCamera } from "../../../domain/vehicle/profile";
import { SPEC } from "../../../domain/vehicle/spec";
import type { EntityIndex } from "./entityIndex";
import { CHASE_CAMERAS } from "./identifiers";

const FIRE_RESISTANCE = "fire_resistance";
const FIRE_RESISTANCE_AMPLIFIER = 0;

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

  protectFromFire(playerId: PlayerId): void {
    const player = this.index.player(playerId);
    if (!player) return;
    const effect = player.getEffect(FIRE_RESISTANCE);
    // addEffect can update an existing effect. Only refresh shorter, finite effects at our level.
    if (
      !effect ||
      (effect.amplifier === FIRE_RESISTANCE_AMPLIFIER &&
        effect.duration > 0 &&
        effect.duration < SPEC.fireResistanceTicks)
    ) {
      player.addEffect(FIRE_RESISTANCE, SPEC.fireResistanceTicks, {
        amplifier: FIRE_RESISTANCE_AMPLIFIER,
        showParticles: false,
      });
    }
    player.extinguishFire(false);
  }
}
