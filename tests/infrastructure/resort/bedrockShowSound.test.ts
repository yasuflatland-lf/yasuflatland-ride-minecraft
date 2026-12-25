import { beforeEach, expect, it, vi } from "vitest";
import { asFurnitureId } from "../../../src/domain/resort/ids";
import { TOILET_SPEC } from "../../../src/domain/resort/shows";
import { BedrockShowSound } from "../../../src/infrastructure/resort/bedrock/bedrockShowSound";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { world } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());
beforeEach(() => vi.clearAllMocks());
it("plays at the entity location in its dimension", () => {
  const playSound = vi.fn();
  const location = { x: 10.5, y: 64, z: 20.5 };
  world.getEntity.mockReturnValue({
    isValid: true,
    dimension: { playSound },
    location,
  });
  new BedrockShowSound().playAt(
    TOILET_SPEC.flushSound,
    asFurnitureId("toilet"),
  );
  expect(world.getEntity).toHaveBeenCalledExactlyOnceWith("toilet");
  expect(playSound).toHaveBeenCalledExactlyOnceWith(
    TOILET_SPEC.flushSound,
    location,
  );
});
it("silences missing or invalid entities and engine errors", () => {
  const sound = new BedrockShowSound();
  const playSound = vi.fn();
  for (const entity of [
    undefined,
    { isValid: false, dimension: { playSound } },
  ]) {
    world.getEntity.mockReturnValue(entity);
    sound.playAt(TOILET_SPEC.flushSound, asFurnitureId("toilet"));
  }
  expect(playSound).not.toHaveBeenCalled();
  world.getEntity.mockImplementation(() => {
    throw Error("unloaded");
  });
  expect(() =>
    sound.playAt(TOILET_SPEC.flushSound, asFurnitureId("toilet")),
  ).not.toThrow();
  world.getEntity.mockReturnValue({
    isValid: true,
    dimension: {
      playSound: () => {
        throw Error("unloaded");
      },
    },
  });
  expect(() =>
    sound.playAt(TOILET_SPEC.flushSound, asFurnitureId("toilet")),
  ).not.toThrow();
});
