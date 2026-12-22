import * as fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { asChairId } from "../../../src/domain/camp/chair";
import { cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { BedrockChairWorld } from "../../../src/infrastructure/camp/bedrock/bedrockChairWorld";
import { CHAIR_KINDS } from "../../../src/infrastructure/camp/identifiers";
import { defined } from "../../support/defined";

const game = vi.hoisted(() => ({ getDimension: vi.fn(), getEntity: vi.fn() }));
vi.mock("@minecraft/server", () => ({
  world: game,
  ItemStack: class {
    constructor(
      public typeId: string,
      public amount: number,
    ) {}
  },
}));

const DIM = asDimensionId("overworld");

function fixture() {
  const dimension = {
    getBlock: vi.fn(),
    getEntities: vi.fn(() => [] as unknown[]),
    spawnEntity: vi.fn(),
    spawnItem: vi.fn(),
  };
  const riders: unknown[] = [];
  const chair = {
    id: "chair",
    typeId: CHAIR_KINDS.low_chair.typeId,
    isValid: true,
    location: { x: 1.5, y: 64, z: 2.5 },
    dimension,
    remove: vi.fn(),
    setRotation: vi.fn(),
    getComponent: vi.fn((name: string) =>
      name === "minecraft:rideable" ? { getRiders: () => riders } : undefined,
    ),
  };
  const container = { getItem: vi.fn(), setItem: vi.fn(), addItem: vi.fn() };
  const player = {
    id: "player",
    typeId: "minecraft:player",
    isValid: true,
    getComponent: vi.fn(() => ({ container })),
    onScreenDisplay: { setActionBar: vi.fn() },
  };
  game.getDimension.mockReturnValue(dimension);
  game.getEntity.mockImplementation((id: string) =>
    id === chair.id ? chair : id === player.id ? player : undefined,
  );
  const isVehicleSpace = vi.fn(() => false);
  return {
    dimension,
    chair,
    riders,
    container,
    player,
    isVehicleSpace,
    chairs: new BedrockChairWorld({ isVehicleSpace }),
  };
}

describe("BedrockChairWorld (ADR 0122)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("identifies only valid, registered chair entities", () => {
    const { chair, chairs } = fixture();
    expect(chairs.kindOf(asChairId("chair"))).toBe("low_chair");
    expect(chairs.kindOf(asChairId("player"))).toBeUndefined();
    expect(chairs.kindOf(asChairId("gone"))).toBeUndefined();
    chair.isValid = false;
    expect(chairs.kindOf(asChairId("chair"))).toBeUndefined();
  });

  it("counts only this add-on's blocks as its own", () => {
    const { dimension, chairs } = fixture();
    dimension.getBlock.mockReturnValueOnce({
      typeId: "yasu_ride:camper_floor",
    });
    expect(chairs.isOwnBlock(DIM, cellOf({ x: 0, y: 0, z: 0 }))).toBe(true);
    dimension.getBlock.mockReturnValueOnce({ typeId: "minecraft:grass_block" });
    expect(chairs.isOwnBlock(DIM, cellOf({ x: 0, y: 0, z: 0 }))).toBe(false);
    dimension.getBlock.mockImplementationOnce(() => {
      throw new Error("outside the world");
    });
    expect(chairs.isOwnBlock(DIM, cellOf({ x: 0, y: 999, z: 0 }))).toBe(false);
  });

  it("asks the vehicles for their space", () => {
    const { chairs, isVehicleSpace } = fixture();
    isVehicleSpace.mockReturnValue(true);
    expect(chairs.isVehicleSpace(DIM, cellOf({ x: 1, y: 2, z: 3 }))).toBe(true);
    expect(isVehicleSpace).toHaveBeenCalledWith(DIM, { x: 1, y: 2, z: 3 });
  });

  // The engine's distance query, over one chair at `at`.
  function oneChairAt(at: { x: number; y: number; z: number }) {
    const { dimension, chair, chairs } = fixture();
    chair.location = at;
    dimension.getEntities.mockImplementation(((query: {
      type: string;
      location: { x: number; y: number; z: number };
      maxDistance: number;
    }) =>
      query.type === CHAIR_KINDS.low_chair.typeId &&
      Math.hypot(
        at.x - query.location.x,
        at.y - query.location.y,
        at.z - query.location.z,
      ) <= query.maxDistance
        ? [chair]
        : []) as never);
    return chairs;
  }

  it("finds a chair of the cell wherever it settled, up to a block down", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: -60, max: 300 }),
        fc.integer({ min: -1000, max: 1000 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (x, y, z, fall) => {
          const chairs = oneChairAt({ x: x + 0.5, y: y - fall, z: z + 0.5 });
          expect(chairs.hasChairAt("low_chair", DIM, cellOf({ x, y, z }))).toBe(
            true,
          );
        },
      ),
    );
  });

  it("ignores a chair of a cell beside it wherever that chair settled", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: -60, max: 300 }),
        fc.integer({ min: -1000, max: 1000 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.constantFrom([1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]),
        (x, y, z, fall, [dx, dz]) => {
          const chairs = oneChairAt({
            x: x + dx + 0.5,
            y: y - fall,
            z: z + dz + 0.5,
          });
          expect(chairs.hasChairAt("low_chair", DIM, cellOf({ x, y, z }))).toBe(
            false,
          );
        },
      ),
    );
  });

  it("spawns the chair turned to the yaw", () => {
    const { dimension, chair, chairs } = fixture();
    dimension.spawnEntity.mockReturnValue(chair);
    chairs.spawnChair("low_chair", DIM, { x: 1.5, y: 64, z: 2.5 }, 135);
    expect(dimension.spawnEntity).toHaveBeenCalledWith(
      CHAIR_KINDS.low_chair.typeId,
      {
        x: 1.5,
        y: 64,
        z: 2.5,
      },
    );
    expect(chair.setRotation).toHaveBeenCalledWith({ x: 0, y: 135 });
  });

  it("removes a chair and returns undefined when its rotation fails", () => {
    const { dimension, chair, chairs } = fixture();
    dimension.spawnEntity.mockReturnValue(chair);
    chair.setRotation.mockImplementation(() => {
      throw new Error("unloaded chunk");
    });
    expect(
      chairs.spawnChair("low_chair", DIM, chair.location, 135),
    ).toBeUndefined();
    expect(chair.remove).toHaveBeenCalledOnce();
  });

  it.each(["low_chair", "noga_chair"] as const)(
    "refunds one %s item to the player",
    (kind) => {
      const { container, chairs } = fixture();
      chairs.paymentFor(kind).refund(asPlayerId("player"), 0);
      expect(container.addItem).toHaveBeenCalledExactlyOnceWith({
        typeId: CHAIR_KINDS[kind].itemId,
        amount: 1,
      });
    },
  );

  it("is occupied only while a player is riding", () => {
    const { chairs, riders } = fixture();
    expect(chairs.isOccupied(asChairId("chair"))).toBe(false);
    riders.push({ id: "mob", typeId: "minecraft:pig" });
    expect(chairs.isOccupied(asChairId("chair"))).toBe(false);
    riders.push({ id: "player", typeId: "minecraft:player" });
    expect(chairs.isOccupied(asChairId("chair"))).toBe(true);
  });

  it.each(["low_chair", "noga_chair"] as const)(
    "drops one %s item at the chair even when a player hits it",
    (kind) => {
      const { dimension, chair, chairs, container } = fixture();
      chair.typeId = CHAIR_KINDS[kind].typeId;
      chairs.returnItem(
        defined(
          chairs.itemReturnOf(asChairId("chair"), asPlayerId("player")),
          "item return",
        ),
      );
      chairs.removeChair(asChairId("chair"));
      expect(dimension.spawnItem).toHaveBeenCalledExactlyOnceWith(
        { typeId: CHAIR_KINDS[kind].itemId, amount: 1 },
        chair.location,
      );
      expect(container.addItem).not.toHaveBeenCalled();
      expect(chair.remove).toHaveBeenCalled();
    },
  );

  it("ignores ids that are not chairs", () => {
    const { dimension, chairs } = fixture();
    expect(chairs.itemReturnOf(asChairId("player"), undefined)).toBeUndefined();
    chairs.removeChair(asChairId("gone"));
    expect(dimension.spawnItem).not.toHaveBeenCalled();
  });

  it.each(["low_chair", "noga_chair"] as const)(
    "takes only the matching %s item from the selected slot",
    (kind) => {
      const { container, chairs } = fixture();
      container.getItem.mockReturnValueOnce({
        typeId: CHAIR_KINDS[kind].itemId,
        amount: 1,
      });
      expect(chairs.paymentFor(kind).consumeItem(asPlayerId("player"), 4)).toBe(
        true,
      );
      expect(container.setItem).toHaveBeenCalledWith(4, undefined);
      container.getItem.mockReturnValueOnce({
        typeId: "minecraft:dirt",
        amount: 1,
      });
      expect(chairs.paymentFor(kind).consumeItem(asPlayerId("player"), 4)).toBe(
        false,
      );
      expect(chairs.paymentFor(kind).consumeItem(asPlayerId("nobody"), 4)).toBe(
        false,
      );
    },
  );

  it("counts only an air block as air, and a cell outside the world as not", () => {
    const { dimension, chairs } = fixture();
    dimension.getBlock.mockReturnValueOnce({ isAir: true });
    expect(chairs.isAir(DIM, cellOf({ x: 0, y: 65, z: 0 }))).toBe(true);
    dimension.getBlock.mockReturnValueOnce({ isAir: false });
    expect(chairs.isAir(DIM, cellOf({ x: 0, y: 64, z: 0 }))).toBe(false);
    dimension.getBlock.mockReturnValueOnce(undefined);
    expect(chairs.isAir(DIM, cellOf({ x: 0, y: 999, z: 0 }))).toBe(false);
  });

  it("finds no chair in an unknown dimension", () => {
    const { chairs } = fixture();
    game.getDimension.mockImplementation(() => {
      throw new Error("unknown dimension");
    });
    expect(
      chairs.hasChairAt(
        "low_chair",
        asDimensionId("nowhere"),
        cellOf({
          x: 0,
          y: 0,
          z: 0,
        }),
      ),
    ).toBe(false);
  });

  it("counts a missing or removed chair as not occupied", () => {
    const { chair, chairs } = fixture();
    expect(chairs.isOccupied(asChairId("gone"))).toBe(false);
    chair.isValid = false;
    expect(chairs.isOccupied(asChairId("chair"))).toBe(false);
  });

  it("shows how many hits are left", () => {
    const { player, chairs } = fixture();
    chairs.showHitsLeft("low_chair", asPlayerId("player"), 2);
    expect(player.onScreenDisplay.setActionBar).toHaveBeenCalledWith({
      translate: CHAIR_KINDS.low_chair.hitsHint,
      with: ["2"],
    });
  });
});
