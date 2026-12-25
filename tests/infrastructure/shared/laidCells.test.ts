import { BlockPermutation, type Dimension } from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type Cell, cellKey, cellOf } from "../../../src/domain/shared/cells";
import { asDimensionId, asVehicleId } from "../../../src/domain/shared/ids";
import type { LaidCell } from "../../../src/domain/shared/laidCells";
import { ticks } from "../../../src/domain/shared/ticks";
import {
  type CellCodec,
  type CellHolder,
  CellLayer,
  savedLaidCells,
} from "../../../src/infrastructure/shared/laidCells";
import {
  createDockBlocks,
  dockCodec,
  dockFixture,
} from "../../support/dockBlocks";
import {
  FakeDynamicProperties,
  resetFakeBedrock,
  withDynamicProperties,
} from "../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

type Block = { id: "a" | "b" | "glow"; n: number };
const codec: CellCodec<Block> = {
  property: "test:cells",
  upgrade: (v) => {
    if (typeof v === "object" && v !== null && "legacy" in v) {
      const { legacy, ...cell } = v;
      return { ...cell, block: { id: "a", n: legacy } };
    }
    return v;
  },
  isCell: (v): v is LaidCell<Block> => {
    if (typeof v !== "object" || v === null) return false;
    const c = v as LaidCell<Block>;
    return (
      [c.x, c.y, c.z].every(Number.isInteger) &&
      c.block !== null &&
      typeof c.block === "object" &&
      ["a", "b", "glow"].includes(c.block.id) &&
      Number.isInteger(c.block.n)
    );
  },
  same: (a, b) => a.id === b.id && a.n === b.n,
  blockIdOf: (b) =>
    b.id === "glow" ? "minecraft:light_block_7" : `test:${b.id}`,
  permutationOf: (b) =>
    BlockPermutation.resolve(codec.blockIdOf(b), { n: b.n }),
};
const cell = (x = 0, id: Block["id"] = "a", n = 0): LaidCell<Block> => ({
  ...cellOf({ x, y: 64, z: 0 }),
  block: { id, n },
});
function fakeDimension(id = "overworld") {
  const unreadable = new Set<string>();
  const blocks = new Map<string, string>();
  const writes: { key: string; typeId: string; kind: string }[] = [];
  let unavailable: "throw" | "undefined" | undefined;
  const at = (c: Cell) => blocks.get(cellKey(c)) ?? "minecraft:air";
  const dimension = {
    id,
    getBlock: (c: Cell) => {
      if (unavailable === "throw") throw new Error("unloaded");
      if (unavailable === "undefined" || unreadable.has(cellKey(c)))
        return undefined;
      return {
        get typeId() {
          return at(c);
        },
        get isAir() {
          return at(c) === "minecraft:air";
        },
        setType: (typeId: string) => {
          writes.push({ key: cellKey(c), typeId, kind: "clear" });
          blocks.set(cellKey(c), typeId);
        },
        setPermutation: (p: { typeId: string }) => {
          writes.push({ key: cellKey(c), typeId: p.typeId, kind: "place" });
          blocks.set(cellKey(c), p.typeId);
        },
      };
    },
  } as unknown as Dimension;
  return {
    dimension,
    unreadable,
    blocks,
    writes,
    at,
    unavailable: (mode: typeof unavailable) => {
      unavailable = mode;
    },
  };
}
function fixture(recheckTicks = ticks(1)) {
  const world = fakeDimension();
  const saved = new FakeDynamicProperties();
  const holder = withDynamicProperties(
    {
      dimension: world.dimension,
      isValid: true,
    },
    saved,
  ) as CellHolder;
  return {
    ...world,
    saved,
    holder,
    layer: new CellLayer<string, Block>(codec, recheckTicks),
  };
}

describe("CellLayer", () => {
  it("clears before placing, and replaces only air, light, or its own previous block", () => {
    const f = fixture();
    f.blocks.set(cellKey(cell(1)), "minecraft:light_block_15");
    f.blocks.set(cellKey(cell(2)), "test:stone");
    f.layer.lay("one", f.holder, [cell(), cell(1), cell(2)]);
    expect(
      f.layer.ownerOf(asDimensionId("overworld"), cell(2)),
    ).toBeUndefined();
    f.writes.length = 0;
    f.layer.lay("one", f.holder, [cell(1, "b"), cell(3)]);
    expect(f.writes.map((w) => w.kind)).toEqual(["clear", "place", "place"]);
    expect(f.at(cell(2))).toBe("test:stone");
    f.blocks.set(cellKey(cell(1)), "test:stone");
    f.layer.lay("one", f.holder, []);
    expect(f.at(cell(1))).toBe("test:stone");
    expect(
      f.layer.ownerOf(asDimensionId("overworld"), cell(1)),
    ).toBeUndefined();
  });

  it.each(["throw", "undefined"] as const)(
    "keeps and saves unreadable cells (%s), then retries clearing",
    (mode) => {
      const f = fixture();
      f.layer.lay("one", f.holder, [cell()]);
      f.unavailable(mode);
      f.layer.lay("one", f.holder, []);
      expect(f.saved.get(codec.property)).toBe(JSON.stringify([cell()]));
      expect(f.layer.ownerOf(asDimensionId("overworld"), cell())).toBe("one");
      f.unavailable(undefined);
      f.layer.lay("one", f.holder, []);
      expect(f.at(cell())).toBe("minecraft:air");
      expect(f.saved.get(codec.property)).toBeUndefined();
      f.layer.lay("one", f.holder, [cell()]);
      f.unavailable(mode);
      f.layer.clearGone(new Set());
      expect(f.layer.ownerOf(asDimensionId("overworld"), cell())).toBe("one");
      f.unavailable(undefined);
      f.layer.clearGone(new Set());
      expect(f.at(cell())).toBe("minecraft:air");
    },
  );

  it("keeps its own light and restores air or another light", () => {
    const f = fixture();
    const glow = cell(0, "glow");
    f.layer.lay("one", f.holder, [glow]);
    f.writes.length = 0;
    f.layer.lay("one", f.holder, [glow]);
    expect(f.writes).toEqual([]);
    for (const typeId of ["minecraft:light_block_15", "minecraft:air"]) {
      f.blocks.set(cellKey(glow), typeId);
      f.layer.lay("one", f.holder, [glow]);
      expect(f.at(glow)).toBe("minecraft:light_block_7");
    }
    expect(f.writes).toHaveLength(2);
  });

  it("rechecks at the configured cadence", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 5 }).map(ticks), (ticks) => {
        const f = fixture(ticks);
        f.layer.lay("one", f.holder, [cell()]);
        for (let k = 1; k <= ticks * 3; k++) {
          f.blocks.set(cellKey(cell()), "minecraft:air");
          f.writes.length = 0;
          f.layer.lay("one", f.holder, [cell()]);
          expect(f.writes.length).toBe(k % ticks === 0 ? 1 : 0);
        }
      }),
    );
  });

  it("persists only changed JSON and never writes an invalid holder", () => {
    const f = fixture();
    f.layer.lay("one", f.holder, [cell()]);
    expect(f.saved.get(codec.property)).toBe(JSON.stringify([cell()]));
    f.layer.lay("one", f.holder, [cell()]);
    expect(f.holder.setDynamicProperty).toHaveBeenCalledTimes(1);
    f.layer.lay("one", f.holder, []);
    expect(f.holder.setDynamicProperty).toHaveBeenLastCalledWith(
      codec.property,
      undefined,
    );
    const invalid = { ...f.holder, isValid: false };
    f.layer.lay("one", invalid, [cell()]);
    expect(f.holder.setDynamicProperty).toHaveBeenCalledTimes(2);
  });

  const deck = [0, 1, 2, 3].map((x) => ({
    ...cellOf({ x, y: 0, z: 0 }),
    block: { type: "deck" as const, height: 8 },
  }));

  it("retries failed writes on the next lay and saves the held cells", async () => {
    const step = fc.record({ wanted: fc.subarray(deck), fails: fc.boolean() });
    await fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 30 }), (steps) => {
        const { car } = dockFixture();
        const layer = createDockBlocks();
        const owner = asVehicleId(car.id);
        const save = car.setDynamicProperty;
        const failure = new Error("save failed");
        let retry = false;
        for (const { wanted, fails } of steps) {
          let attempted = false;
          car.setDynamicProperty = (key, value) => {
            attempted = true;
            if (fails) throw failure;
            if (wanted.length === 0) expect(value).toBeUndefined();
            save(key, value);
          };
          let threw = false;
          try {
            layer.lay(owner, car, wanted);
          } catch (error) {
            expect(error).toBe(failure);
            threw = true;
          }
          if (retry) expect(attempted).toBe(true);
          expect(threw).toBe(attempted && fails);
          retry = threw;
          if (!threw) {
            expect(new Set(savedLaidCells(car, dockCodec))).toEqual(
              new Set(layer.restore(car)),
            );
          }
        }
      }),
      {
        examples: [
          [
            [
              { wanted: deck, fails: true },
              { wanted: [], fails: true },
              { wanted: [], fails: false },
            ],
          ],
        ],
      },
    );
  });

  it("saves once after a failure so a fresh layer can clear the block", () => {
    const { car, at } = dockFixture();
    const owner = asVehicleId(car.id);
    const layer = createDockBlocks();
    const wanted = deck.slice(0, 1);
    const save = vi
      .spyOn(car, "setDynamicProperty")
      .mockImplementationOnce(() => {
        throw new Error("save failed");
      });
    expect(() => layer.lay(owner, car, wanted)).toThrow("save failed");
    save.mockClear();
    for (let i = 0; i < 100; i++) layer.lay(owner, car, wanted);
    expect(save).toHaveBeenCalledTimes(1);
    const position = cellOf({ x: 0, y: 0, z: 0 });
    expect(at(position).typeId).not.toBe("minecraft:air");
    createDockBlocks().lay(owner, car, []);
    expect(at(position).typeId).toBe("minecraft:air");
  });

  it("only clears gone holders and preserves live owners", () => {
    const f = fixture();
    f.layer.lay("unknown", undefined, [cell()]);
    expect(f.writes).toEqual([]);
    f.layer.lay("one", f.holder, [cell()]);
    f.layer.lay("one", undefined, [cell(1)]);
    expect(f.at(cell())).toBe("minecraft:air");
    expect(f.at(cell(1))).toBe("minecraft:air");
    f.layer.lay("one", f.holder, [cell()]);
    const other = { ...f.holder, getDynamicProperty: () => undefined };
    f.layer.lay("two", other, [cell(1)]);
    f.layer.clearGone(new Set(["two"]));
    expect(f.at(cell())).toBe("minecraft:air");
    expect(f.at(cell(1))).toBe("test:a");
  });

  it.each(["lay", "live", "gone"])(
    "keeps ownership until an old dimension is cleared by %s",
    (retry) => {
      const f = fixture();
      const next = fakeDimension("nether");
      const moved = { ...f.holder, dimension: next.dimension };
      const home = asDimensionId(f.dimension.id);
      f.layer.lay("one", f.holder, [cell()]);
      f.unavailable("throw");
      f.layer.lay("one", moved, [cell(1)]);
      expect(f.layer.ownerOf(home, cell())).toBe("one");
      expect(f.layer.laidBlockOwner(home, cell(), "test:a")).toBe("one");
      expect(f.saved.get(codec.property)).toBe(JSON.stringify([cell(1)]));
      f.unavailable(undefined);
      if (retry === "lay") f.layer.lay("one", moved, [cell(1)]);
      else f.layer.clearGone(new Set(retry === "live" ? ["one"] : []));
      expect(f.at(cell())).toBe("minecraft:air");
      expect(f.layer.ownerOf(home, cell())).toBeUndefined();
      expect(next.at(cell(1))).toBe(
        retry === "gone" ? "minecraft:air" : "test:a",
      );
    },
  );

  it("reads held cells from the save, then from each dimension until clear succeeds", () => {
    const f = fixture();
    f.saved.set(codec.property, JSON.stringify([cell()]));
    expect(f.layer.held("one", f.holder)).toEqual([cell()]);
    f.layer.lay("one", f.holder, [cell()]);
    const next = fakeDimension("nether");
    const moved = { ...f.holder, dimension: next.dimension };
    f.unavailable("throw");
    f.layer.lay("one", moved, [cell(1)]);
    expect(f.layer.held("one", f.holder)).toEqual([cell()]);
    expect(f.layer.held("one", moved)).toEqual([cell(1)]);
    next.unavailable("undefined");
    expect(f.layer.clear("one", moved)).toEqual([cell(1), cell()]);
    f.unavailable(undefined);
    next.unavailable(undefined);
    expect(f.layer.clear("one", moved)).toEqual([]);
  });

  it("forgets ownership without touching the block or saved cells", () => {
    const f = fixture();
    f.layer.lay("one", f.holder, [cell()]);
    f.layer.forget("one");
    expect(
      f.layer.ownerOf(asDimensionId(f.dimension.id), cell()),
    ).toBeUndefined();
    expect(f.at(cell())).toBe("test:a");
    expect(f.layer.restore("one", f.holder)).toEqual([cell()]);
  });

  it("intoAirOnly skips new lights and does not count a held light as lost", () => {
    const f = fixture();
    const layer = new CellLayer<string, Block>(
      { ...codec, intoAirOnly: true },
      ticks(1),
    );
    layer.lay("one", f.holder, [cell()]);
    const light = "minecraft:light_block_15";
    f.blocks.set(cellKey(cell()), light);
    f.blocks.set(cellKey(cell(1)), light);
    const read = vi.spyOn(f.dimension, "getBlock");
    layer.lay("one", f.holder, [cell(), cell(1)]);
    expect(read).toHaveBeenCalledTimes(2);
    expect(layer.held("one", f.holder)).toEqual([cell()]);
    expect(f.at(cell())).toBe(light);
    expect(f.at(cell(1))).toBe(light);
  });

  it("protects player blocks and tracks every placement through moves and unavailable chunks", async () => {
    const grid = Array.from({ length: 8 }, (_, x) => cell(x));
    const operation = fc.oneof(
      fc.record({ kind: fc.constant("lay"), wanted: fc.subarray(grid) }),
      fc.record({ kind: fc.constantFrom("move", "clear") }),
      fc.record({
        kind: fc.constantFrom("hide", "show", "player"),
        target: fc.constantFrom(...grid),
      }),
    );
    await fc.assert(
      fc.property(
        fc.array(operation, { minLength: 10, maxLength: 60 }),
        (steps) => {
          const f = fixture();
          const other = fakeDimension("nether");
          const worlds = [f, other];
          let current = f.dimension.id;
          const playerCells = new Set<string>();
          for (const step of steps) {
            const world = current === f.dimension.id ? f : other;
            const holder = { ...f.holder, dimension: world.dimension };
            switch (step.kind) {
              case "move":
                current = world === f ? other.dimension.id : f.dimension.id;
                break;
              case "lay":
                f.layer.lay("one", holder, step.wanted);
                break;
              case "clear":
                f.layer.clear("one", holder);
                break;
              case "hide":
                world.unreadable.add(cellKey(step.target));
                break;
              case "show":
                world.unreadable.delete(cellKey(step.target));
                break;
              case "player":
                world.blocks.set(cellKey(step.target), "test:stone");
                playerCells.add(current + cellKey(step.target));
                break;
            }
            for (const w of worlds) {
              const id = asDimensionId(w.dimension.id);
              for (const c of grid) {
                if (playerCells.has(id + cellKey(c)))
                  expect(w.at(c)).toBe("test:stone");
                if (w.at(c) === "test:a")
                  expect(f.layer.ownerOf(id, c)).toBe("one");
              }
            }
          }
          for (const w of worlds) w.unreadable.clear();
          const dimension =
            current === f.dimension.id ? f.dimension : other.dimension;
          expect(f.layer.clear("one", { ...f.holder, dimension })).toEqual([]);
          for (const w of worlds)
            for (const c of grid)
              expect(w.at(c)).toBe(
                playerCells.has(w.dimension.id + cellKey(c))
                  ? "test:stone"
                  : "minecraft:air",
              );
        },
      ),
    );
  });

  it("reports held keys from the save before the first lay, then from the laid cells in the holder's dimension only", async () => {
    await fc.assert(
      fc.property(
        fc.uniqueArray(fc.integer({ min: -20, max: 20 }), { maxLength: 6 }),
        fc.uniqueArray(fc.integer({ min: -20, max: 20 }), { maxLength: 6 }),
        (savedXs, laidXs) => {
          const f = fixture();
          const keys = (xs: number[]) =>
            new Set(xs.map((x) => cellKey(cell(x))));
          f.saved.set(
            codec.property,
            JSON.stringify(savedXs.map((x) => cell(x))),
          );
          expect(f.layer.heldKeys("one", f.holder)).toEqual(keys(savedXs));
          f.layer.lay(
            "one",
            f.holder,
            laidXs.map((x) => cell(x)),
          );
          expect(f.layer.heldKeys("one", f.holder)).toEqual(keys(laidXs));
          const away = {
            ...f.holder,
            dimension: fakeDimension("nether").dimension,
          };
          expect(f.layer.heldKeys("one", away)).toEqual(new Set());
        },
      ),
    );
  });

  it("looks up the first owner by dimension, predicate, and exact block id", () => {
    const f = fixture();
    f.layer.lay("one", f.holder, [cell()]);
    const other = {
      ...f.holder,
      getDynamicProperty: () => JSON.stringify([cell()]),
    };
    f.layer.lay("two", other, [cell()]);
    const d = asDimensionId("overworld");
    expect(f.layer.ownerOf(d, cell())).toBe("one");
    expect(f.layer.ownerOf(asDimensionId("nether"), cell())).toBeUndefined();
    expect(f.layer.ownerOf(d, cell(), (b) => b.id === "b")).toBeUndefined();
    expect(f.layer.laidBlockOwner(d, cell(), "test:a")).toBe("one");
    expect(f.layer.laidBlockOwner(d, cell(), "test:b")).toBeUndefined();
  });
});

it("upgrades before validation and ignores unreadable or invalid saved entries without writing", () => {
  const f = fixture();
  f.saved.set(
    codec.property,
    JSON.stringify([{ x: 0, y: 64, z: 0, legacy: 2 }, "junk", { x: 1 }]),
  );
  expect(savedLaidCells(f.holder, codec)).toEqual([cell(0, "a", 2)]);
  for (const raw of [undefined, 12, "{}", "bad", '["junk"]']) {
    f.saved.set(codec.property, raw);
    expect(savedLaidCells(f.holder, codec)).toEqual([]);
  }
  expect(f.holder.setDynamicProperty).not.toHaveBeenCalled();
});
