import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { PlaceTable } from "../../../src/application/camp/placeTable";
import { TABLE_SPEC } from "../../../src/domain/camp/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { facePlayer } from "../../../src/domain/shared/facing";
import { asDimensionId } from "../../../src/domain/shared/ids";
import { playerId } from "../../support/buildValues";
import { fakeTableWorld as fakeWorld } from "./fakeTableWorld";

const dimensionId = asDimensionId("overworld");

describe("placing a camp table", () => {
  it("centers it between two ground cells so two chairs align under its ends", () => {
    const world = fakeWorld();
    const place = new PlaceTable(world);
    expect(
      place.execute({
        playerId,
        dimensionId,
        blockLocation: cellOf({ x: 4, y: 7, z: 2 }),
        yaw: 180,
        slot: 1,
      }),
    ).toBe(true);
    expect(world.spawnTable).toHaveBeenCalledWith(
      dimensionId,
      { x: 5, y: 8, z: 2.5 },
      0,
    );
  });

  const cmd = {
    playerId,
    dimensionId,
    blockLocation: cellOf({ x: 4, y: 7, z: 2 }),
    yaw: 180,
    slot: 1,
  };

  it("refuses when other gear stands in its cells and keeps the item", () => {
    const world = fakeWorld();
    world.occupancy.isOccupied.mockReturnValue(true);
    expect(new PlaceTable(world).execute(cmd)).toBe(false);
    expect(world.occupancy.isOccupied).toHaveBeenCalledExactlyOnceWith(
      dimensionId,
      [
        { x: 4, y: 8, z: 2 },
        { x: 5, y: 8, z: 2 },
      ],
    );
    expect(world.consumeItem).not.toHaveBeenCalled();
    expect(world.spawnTable).not.toHaveBeenCalled();
  });

  it("refuses to stack a second table on the same spot and keeps the item", () => {
    const world = fakeWorld();
    vi.mocked(world.hasTableNear).mockReturnValue(true);
    expect(new PlaceTable(world).execute(cmd)).toBe(false);
    expect(world.hasTableNear).toHaveBeenCalledWith(dimensionId, {
      x: 5,
      y: 8,
      z: 2.5,
    });
    expect(world.consumeItem).not.toHaveBeenCalled();
    expect(world.spawnTable).not.toHaveBeenCalled();
  });

  it("checks each ground block before its column and completes that column before moving on", () => {
    const world = fakeWorld();
    const first = cmd.blockLocation;
    const second = { ...first, x: first.x + 1 };
    world.isOwnBlock.mockImplementation(
      (_dimension, cell) => cell.x === second.x,
    );
    expect(new PlaceTable(world).execute(cmd)).toBe(false);
    expect(world.isOwnBlock.mock.calls).toEqual([
      [dimensionId, first],
      [dimensionId, second],
    ]);
    expect(world.isAir.mock.calls).toEqual([
      [dimensionId, { ...first, y: first.y + 1 }],
      [dimensionId, { ...first, y: first.y + 2 }],
    ]);
    const [firstColumn, secondColumn] =
      world.isOwnBlock.mock.invocationCallOrder;
    expect(firstColumn).toBeLessThan(
      world.isAir.mock.invocationCallOrder[0] ?? 0,
    );
    expect(secondColumn).toBeGreaterThan(
      world.isVehicleSpace.mock.invocationCallOrder[1] ?? Infinity,
    );
    expect(world.hasTableNear).not.toHaveBeenCalled();
  });

  it("checks both table cells and centers the table for any yaw", async () => {
    await fc.assert(
      fc.property(
        fc
          .record({
            x: fc.integer({ min: -100, max: 100 }),
            y: fc.integer({ min: -60, max: 300 }),
            z: fc.integer({ min: -100, max: 100 }),
          })
          .map(cellOf),
        fc.integer({ min: -360, max: 360 }),
        fc.constantFrom("none", "own", "air", "vehicle", "camp", "near"),
        fc.integer({ min: 0, max: 1 }),
        fc.integer({ min: 1, max: TABLE_SPEC.clearance }),
        (blockLocation, yaw, obstacle, index, dy) => {
          const world = {
            ...fakeWorld(),
            isCampSpace: () => obstacle === "camp",
          };
          const facing = facePlayer(yaw);
          const alongX = Math.abs(facing) % 180 === 0;
          const cell = {
            x: blockLocation.x + (alongX ? index : 0),
            y: blockLocation.y,
            z: blockLocation.z + (alongX ? 0 : index),
          };
          const matches = (at: typeof cell, height: number) =>
            at.x === cell.x && at.y === cell.y + height && at.z === cell.z;
          world.isOwnBlock.mockImplementation(
            (_d, at) => obstacle === "own" && matches(at, 0),
          );
          world.isAir.mockImplementation(
            (_d, at) => obstacle !== "air" || !matches(at, dy),
          );
          world.isVehicleSpace.mockImplementation(
            (_d, at) => obstacle === "vehicle" && matches(at, dy),
          );
          world.hasTableNear.mockReturnValue(obstacle === "near");
          const placed = new PlaceTable(world).execute({
            ...cmd,
            blockLocation,
            yaw,
          });
          const allowed = obstacle === "none" || obstacle === "camp";
          expect(placed).toBe(allowed);
          if (!allowed) {
            expect(world.consumeItem).not.toHaveBeenCalled();
            expect(world.spawnTable).not.toHaveBeenCalled();
          } else {
            expect(world.spawnTable).toHaveBeenCalledExactlyOnceWith(
              dimensionId,
              {
                x: blockLocation.x + (alongX ? 1 : 0.5),
                y: blockLocation.y + 1,
                z: blockLocation.z + (alongX ? 0.5 : 1),
              },
              facing,
            );
          }
        },
      ),
    );
  });

  it("accepts a block's top face only, and never one of our own blocks", () => {
    const world = fakeWorld();
    const place = new PlaceTable(world);
    const block = cellOf({ x: 1, y: 2, z: 3 });
    expect(place.canUseBlock(dimensionId, block, "up")).toBe(true);
    expect(place.canUseBlock(dimensionId, block, "north")).toBe(false);
    vi.mocked(world.isOwnBlock).mockReturnValue(true);
    expect(place.canUseBlock(dimensionId, block, "up")).toBe(false);
  });
});
