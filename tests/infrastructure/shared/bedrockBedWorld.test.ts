import type { Player } from "@minecraft/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { BedrockBedWorld } from "../../../src/infrastructure/shared/bedrockBedWorld";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const world = Object.assign(fakeBedrock.world, { setTimeOfDay: vi.fn() });
const { system } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

function fixture() {
  const player = {
    id: "player",
    typeId: "minecraft:player",
    getSpawnPoint: vi.fn(),
    setSpawnPoint: vi.fn(),
    camera: { fade: vi.fn() },
    onScreenDisplay: { setActionBar: vi.fn() },
  };
  return {
    player,
    bed: new BedrockBedWorld({
      player: (id) =>
        id === player.id ? (player as unknown as Player) : undefined,
    }),
  };
}

describe("BedrockBedWorld (ADR 0092)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("sets the player's spawn point to the bed cell in its dimension", () => {
    const { player, bed } = fixture();
    const dimension = { id: "minecraft:overworld" };
    world.getDimension.mockImplementation((id: string) =>
      id === "minecraft:overworld" ? dimension : undefined,
    );
    bed.setSpawnPoint(
      asPlayerId("player"),
      asDimensionId("minecraft:overworld"),
      cellOf({ x: 1, y: 65, z: 2 }),
    );
    expect(player.setSpawnPoint).toHaveBeenCalledExactlyOnceWith({
      dimension,
      x: 1,
      y: 65,
      z: 2,
    });
  });

  it("clears a matching spawn point", () => {
    const { player, bed } = fixture();
    const cell = cellOf({ x: 1, y: 65, z: 2 });
    player.getSpawnPoint.mockReturnValue({
      dimension: { id: "minecraft:overworld" },
      ...cell,
    });
    bed.clearSpawnPoint(
      asPlayerId("player"),
      asDimensionId("minecraft:overworld"),
      cell,
    );
    expect(player.setSpawnPoint).toHaveBeenCalledExactlyOnceWith();
  });

  it.each([
    { dimension: { id: "minecraft:nether" }, x: 1, y: 65, z: 2 },
    { dimension: { id: "minecraft:overworld" }, x: 2, y: 65, z: 2 },
    { dimension: { id: "minecraft:overworld" }, x: 1, y: 66, z: 2 },
    { dimension: { id: "minecraft:overworld" }, x: 1, y: 65, z: 3 },
    undefined,
  ])("does not clear a different or missing spawn point: %s", (spawn) => {
    const { player, bed } = fixture();
    player.getSpawnPoint.mockReturnValue(spawn);
    bed.clearSpawnPoint(
      asPlayerId("player"),
      asDimensionId("minecraft:overworld"),
      cellOf({ x: 1, y: 65, z: 2 }),
    );
    expect(player.setSpawnPoint).not.toHaveBeenCalled();
  });

  it.each(["getSpawnPoint", "setSpawnPoint"] as const)(
    "handles %s throwing",
    (method) => {
      const { player, bed } = fixture();
      const cell = cellOf({ x: 1, y: 65, z: 2 });
      player.getSpawnPoint.mockReturnValue({
        dimension: { id: "minecraft:overworld" },
        ...cell,
      });
      player[method].mockImplementation(() => {
        throw new Error("unavailable");
      });
      expect(() =>
        bed.clearSpawnPoint(
          asPlayerId("player"),
          asDimensionId("minecraft:overworld"),
          cell,
        ),
      ).not.toThrow();
    },
  );

  it("fades the screen and wakes up in the morning once it is black", () => {
    const { player, bed } = fixture();
    bed.sleep(asPlayerId("player"));
    expect(player.camera.fade).toHaveBeenCalledExactlyOnceWith({
      fadeColor: { red: 0, green: 0, blue: 0 },
      fadeTime: { fadeInTime: 0.5, holdTime: 1, fadeOutTime: 0.5 },
    });
    expect(system.runTimeout).toHaveBeenCalledOnce();
    const [wake, delay] = system.runTimeout.mock.calls[0] ?? [];
    expect(delay).toBe(10);
    expect(world.setTimeOfDay).not.toHaveBeenCalled();
    wake();
    expect(world.setTimeOfDay).toHaveBeenCalledExactlyOnceWith(0);
  });

  it("does nothing for a missing player", () => {
    const { player, bed } = fixture();
    bed.sleep(asPlayerId("missing"));
    bed.clearSpawnPoint(
      asPlayerId("missing"),
      asDimensionId("minecraft:overworld"),
      cellOf({ x: 1, y: 65, z: 2 }),
    );
    bed.setSpawnPoint(
      asPlayerId("missing"),
      asDimensionId("minecraft:overworld"),
      cellOf({ x: 1, y: 65, z: 2 }),
    );
    expect(() =>
      bed.showMessage(asPlayerId("missing"), "sleep_at_night"),
    ).not.toThrow();
    expect(player.camera.fade).not.toHaveBeenCalled();
    expect(system.runTimeout).not.toHaveBeenCalled();
    expect(player.setSpawnPoint).not.toHaveBeenCalled();
    expect(player.getSpawnPoint).not.toHaveBeenCalled();
    expect(player.onScreenDisplay.setActionBar).not.toHaveBeenCalled();
  });

  it("shows the night-only message on the action bar", () => {
    const { player, bed } = fixture();
    bed.showMessage(asPlayerId("player"), "sleep_at_night");
    expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledExactlyOnceWith(
      { translate: "yasu_ride.message.sleep_at_night" },
    );
  });
});
