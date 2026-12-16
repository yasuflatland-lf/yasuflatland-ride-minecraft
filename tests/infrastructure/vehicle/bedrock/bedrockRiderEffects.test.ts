import type { Effect, Player } from "@minecraft/server";
import { describe, expect, it, vi } from "vitest";
import { asPlayerId } from "../../../../src/domain/shared/ids";
import { seconds } from "../../../../src/domain/shared/ticks";
import { BedrockRiderEffects } from "../../../../src/infrastructure/vehicle/bedrock/bedrockRiderEffects";

const rider = asPlayerId("rider");

function fixture(effect?: Pick<Effect, "amplifier" | "duration">) {
  const player = {
    getEffect: vi.fn(() => effect),
    addEffect: vi.fn(),
    extinguishFire: vi.fn(),
  };
  return {
    effects: new BedrockRiderEffects({
      player: () => player as unknown as Player,
    }),
    player,
  };
}

describe("BedrockRiderEffects", () => {
  it.each([undefined, { amplifier: 0, duration: seconds(12) - 1 }])(
    "applies or refreshes 12 seconds of fire resistance given %j",
    (effect) => {
      const { effects, player } = fixture(effect);
      effects.protect(rider, "fire");
      expect(player.getEffect).toHaveBeenCalledWith("fire_resistance");
      expect(player.addEffect).toHaveBeenCalledExactlyOnceWith(
        "fire_resistance",
        seconds(12),
        { amplifier: 0, showParticles: false },
      );
      expect(player.extinguishFire).toHaveBeenCalledExactlyOnceWith(false);
    },
  );

  it.each([
    { amplifier: 0, duration: seconds(12) },
    { amplifier: 0, duration: seconds(180) },
    { amplifier: 1, duration: seconds(2) },
    { amplifier: 0, duration: -1 },
  ])("preserves fire resistance %j and still extinguishes fire", (effect) => {
    const { effects, player } = fixture(effect);
    effects.protect(rider, "fire");
    expect(player.addEffect).not.toHaveBeenCalled();
    expect(player.extinguishFire).toHaveBeenCalledExactlyOnceWith(false);
  });

  it.each([undefined, { amplifier: 4, duration: seconds(12) - 1 }])(
    "applies or refreshes 12 seconds of Resistance V given %j",
    (effect) => {
      const { effects, player } = fixture(effect);
      effects.protect(rider, "damage");
      expect(player.getEffect).toHaveBeenCalledWith("resistance");
      expect(player.addEffect).toHaveBeenCalledExactlyOnceWith(
        "resistance",
        seconds(12),
        { amplifier: 4, showParticles: false },
      );
      expect(player.extinguishFire).not.toHaveBeenCalled();
    },
  );

  it.each([
    { amplifier: 4, duration: seconds(12) },
    { amplifier: 4, duration: seconds(180) },
    { amplifier: 0, duration: seconds(2) },
    { amplifier: 5, duration: seconds(2) },
    { amplifier: 4, duration: -1 },
  ])("preserves resistance %j", (effect) => {
    const { effects, player } = fixture(effect);
    effects.protect(rider, "damage");
    expect(player.getEffect).toHaveBeenCalledWith("resistance");
    expect(player.addEffect).not.toHaveBeenCalled();
    expect(player.extinguishFire).not.toHaveBeenCalled();
  });
});
