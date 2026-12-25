import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import {
  PlaceChair,
  type PlaceChairCommand,
} from "../../../src/application/camp/placeChair";
import { chairYaw } from "../../../src/domain/camp/chair";
import { type Cell, cellKey, cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../src/domain/shared/ids";
import { playerId } from "../../support/buildValues";
import { FakeChairWorld } from "./fakeChairWorld";

const DIM = asDimensionId("minecraft:overworld");
const block = fc
  .record({
    x: fc.integer({ min: -100, max: 100 }),
    y: fc.integer({ min: -60, max: 300 }),
    z: fc.integer({ min: -100, max: 100 }),
  })
  .map(cellOf);
const command = fc.record({
  blockLocation: block,
  yaw: fc.double({ min: -180, max: 180, noNaN: true }),
  slot: fc.integer({ min: 0, max: 8 }),
});
const cmdOf = (c: {
  blockLocation: Cell;
  yaw: number;
  slot: number;
}): PlaceChairCommand => ({
  ...c,
  kind: "low_chair",
  playerId: asPlayerId("player"),
  dimensionId: DIM,
});
const up = (b: { x: number; y: number; z: number }, dy: number) =>
  cellKey(cellOf({ x: b.x, y: b.y + dy, z: b.z }));

type Refusal = "vehicle" | "own" | "room1" | "room2" | "chair" | "consume";
const REFUSALS: Refusal[] = [
  "vehicle",
  "own",
  "room1",
  "room2",
  "chair",
  "consume",
];

function refuse(
  world: FakeChairWorld,
  b: PlaceChairCommand["blockLocation"],
  why: Refusal,
) {
  if (why === "vehicle") world.vehicleSpace.add(up(b, 1));
  if (why === "own") world.ownBlocks.add(up(b, 0));
  if (why === "room1") world.solid.add(up(b, 1));
  if (why === "room2") world.solid.add(up(b, 2));
  if (why === "chair") world.chairs.add(up(b, 1));
  if (why === "consume") world.consumeResult = false;
}

describe("PlaceChair (ADR 0122)", () => {
  it("spawns one chair on top of the block, facing the player, and takes the item from the slot", async () => {
    await fc.assert(
      fc.property(command, (c) => {
        const world = new FakeChairWorld();
        expect(new PlaceChair(world).execute(cmdOf(c))).toBe(true);
        const b = c.blockLocation;
        expect(world.spawned).toEqual([
          {
            kind: "low_chair",
            at: { x: b.x + 0.5, y: b.y + 1, z: b.z + 0.5 },
            yaw: chairYaw(c.yaw),
          },
        ]);
        expect(world.consumed).toEqual([
          { kind: "low_chair", playerId: asPlayerId("player"), slot: c.slot },
        ]);
      }),
    );
  });

  it("leaves the item and spawns nothing on any refusal", async () => {
    await fc.assert(
      fc.property(
        command,
        fc.subarray(REFUSALS, { minLength: 1 }),
        (c, whys) => {
          const world = new FakeChairWorld();
          for (const why of whys) refuse(world, c.blockLocation, why);
          expect(new PlaceChair(world).execute(cmdOf(c))).toBe(false);
          expect(world.spawned).toEqual([]);
          expect(world.consumed).toEqual([]);
        },
      ),
    );
  });

  it("checks vehicle space only at the seat, before checking the two air cells", () => {
    const blockLocation = cellOf({ x: 0, y: 64, z: 0 });
    const world = new FakeChairWorld();
    world.vehicleSpace.add(up(blockLocation, 2));
    const ownBlock = vi.spyOn(world, "isOwnBlock");
    const vehicle = vi.spyOn(world, "isVehicleSpace");
    const air = vi.spyOn(world, "isAir");
    const nearby = vi.spyOn(world, "hasChairAt");
    expect(
      new PlaceChair(world).execute(cmdOf({ blockLocation, yaw: 0, slot: 0 })),
    ).toBe(true);
    expect(ownBlock).toHaveBeenCalledBefore(vehicle);
    expect(vehicle).toHaveBeenCalledExactlyOnceWith(DIM, {
      ...blockLocation,
      y: 65,
    });
    expect(vehicle).toHaveBeenCalledBefore(air);
    expect(air.mock.calls).toEqual([
      [DIM, { ...blockLocation, y: 65 }],
      [DIM, { ...blockLocation, y: 66 }],
    ]);
    expect(air).toHaveBeenCalledBefore(nearby);
  });

  describe("cellFor", () => {
    it("gives the clicked block from its top face only", () => {
      const world = new FakeChairWorld();
      const place = new PlaceChair(world);
      const at = cellOf({ x: 3, y: 64, z: -2 });
      expect(place.cellFor(DIM, at, "up")).toEqual(at);
      for (const face of ["down", "north", "south", "east", "west"] as const)
        expect(place.cellFor(DIM, at, face)).toBeUndefined();
    });

    it("leaves the click alone on our blocks and in the vehicles' space", async () => {
      await fc.assert(
        fc.property(
          block,
          fc.constantFrom<Refusal>("vehicle", "own"),
          (b, why) => {
            const world = new FakeChairWorld();
            refuse(world, b, why);
            expect(new PlaceChair(world).cellFor(DIM, b, "up")).toBeUndefined();
          },
        ),
      );
    });

    it("still claims the click where only the room above is missing, so execute can refuse it", () => {
      const world = new FakeChairWorld();
      const b = cellOf({ x: 0, y: 64, z: 0 });
      refuse(world, b, "room1");
      expect(new PlaceChair(world).cellFor(DIM, b, "up")).toEqual(b);
    });
  });
});

it("refunds only a paid chair item when spawning fails", async () => {
  await fc.assert(
    fc.property(
      command,
      fc.constantFrom("low_chair", "noga_chair"),
      fc.record({
        creative: fc.boolean(),
        hasPlayer: fc.boolean(),
        consumeOk: fc.boolean(),
        spawnOk: fc.boolean(),
      }),
      (input, kind, { creative, hasPlayer, consumeOk, spawnOk }) => {
        const world = new FakeChairWorld();
        world.creative = creative;
        world.consumeResult = consumeOk;
        world.failSpawn = !spawnOk;
        const owesPayment = hasPlayer && !creative;
        const paid = owesPayment && consumeOk;
        const placed = new PlaceChair(world).execute({
          ...cmdOf(input),
          kind,
          playerId: hasPlayer ? playerId : undefined,
        });
        expect(placed).toBe((!owesPayment || paid) && spawnOk);
        expect(world.consumed).toEqual(
          paid ? [{ kind, playerId, slot: input.slot }] : [],
        );
        expect(world.refunded).toEqual(
          paid && !spawnOk ? [{ kind, playerId, slot: input.slot }] : [],
        );
        expect(world.spawned).toHaveLength(placed ? 1 : 0);
        if (placed) expect(world.spawned[0]?.kind).toBe(kind);
      },
    ),
  );
});

it("refuses when other gear stands in its cells and keeps the item", () => {
  const world = new FakeChairWorld();
  world.occupancy.isOccupied.mockReturnValue(true);
  const cmd = cmdOf({
    blockLocation: cellOf({ x: 4, y: 60, z: 5 }),
    yaw: 0,
    slot: 0,
  });
  expect(new PlaceChair(world).execute(cmd)).toBe(false);
  expect(world.occupancy.isOccupied).toHaveBeenCalledExactlyOnceWith(DIM, [
    { x: 4, y: 61, z: 5 },
  ]);
  expect(world.consumed).toEqual([]);
  expect(world.spawned).toEqual([]);
});
