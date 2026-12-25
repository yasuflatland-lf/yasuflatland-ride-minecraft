import { BlockPermutation, type Dimension } from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GAS_LANTERN_SPEC } from "../../../../src/domain/camp/spec";
import {
  type Cell,
  cellKey,
  cellOf,
} from "../../../../src/domain/shared/cells";
import { asDimensionId, asVehicleId } from "../../../../src/domain/shared/ids";
import type { LaidCell } from "../../../../src/domain/shared/laidCells";
import { ticks } from "../../../../src/domain/shared/ticks";
import { BULLDOZER_SPEC } from "../../../../src/domain/vehicle/kinds/bulldozer/spec";
import {
  type CellCodec,
  type CellHolder,
  CellLayer,
  savedLaidCells,
} from "../../../../src/infrastructure/shared/laid/laidCells";
import { lightBlockId } from "../../../../src/infrastructure/shared/laid/lightBlocks";
import { lightCellCodec } from "../../../../src/infrastructure/shared/laid/lightCells";
import { LightClaims } from "../../../../src/infrastructure/shared/laid/lightClaims";
import { HEADLIGHT_RECHECK_TICKS } from "../../../../src/infrastructure/vehicle/bedrock/headlightBlocks";
import {
  createDockBlocks,
  dockCodec,
  dockFixture,
} from "../../../support/dockBlocks";
import {
  FakeDynamicProperties,
  resetFakeBedrock,
  withDynamicProperties,
} from "../../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../../support/fakeBedrock")).fakeBedrockModule(),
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

const sharedCell = cellOf({ x: 0, y: 64, z: 0 });
const light = (level: number) => ({ ...sharedCell, block: { level } });

it("keeps the Gas Lantern lit without writes on both bulldozer and lantern rechecks", () => {
  const f = fixture();
  const claims = new LightClaims();
  const headlights = new CellLayer(
    lightCellCodec("test:headlights"),
    HEADLIGHT_RECHECK_TICKS,
    claims,
  );
  const lantern = new CellLayer(
    lightCellCodec("test:lantern"),
    GAS_LANTERN_SPEC.cellRecheckTicks,
    claims,
  );
  const beam = [light(BULLDOZER_SPEC.headlightLevels[0])];
  const glow = [light(GAS_LANTERN_SPEC.light)];
  headlights.lay("dozer", f.holder, beam);
  lantern.lay("lamp", f.holder, glow);
  f.writes.length = 0;
  const read = vi.spyOn(f.dimension, "getBlock");
  for (let i = 0; i < HEADLIGHT_RECHECK_TICKS; i++)
    headlights.lay("dozer", f.holder, beam);
  lantern.lay("lamp", f.holder, glow);
  expect(f.writes).toEqual([]);
  expect(read).toHaveBeenCalledTimes(2);
  expect(f.at(sharedCell)).toBe(lightBlockId(GAS_LANTERN_SPEC.light));
});

describe("shared light cells", () => {
  const level = fc.integer({ min: 0, max: 15 });
  const side = fc.constantFrom(0 as const, 1 as const);
  function pair() {
    const claims = new LightClaims();
    const layers = [
      new CellLayer(lightCellCodec("test:a"), ticks(1), claims),
      new CellLayer(lightCellCodec("test:b"), ticks(1), claims),
    ] as const;
    return { ...fixture(), layers };
  }

  it("shows the brightest active light after every lay, recheck or clear", async () => {
    const step = fc.record({
      side,
      action: fc.constantFrom("lay", "recheck", "clear"),
    });
    await fc.assert(
      fc.property(
        fc.tuple(level, level),
        fc.array(step, { minLength: 1, maxLength: 80 }),
        (levels, steps) => {
          const f = pair();
          const active = new Set<number>();
          for (const { side, action } of steps) {
            const layer = f.layers[side];
            if (action === "lay") active.add(side);
            if (action === "clear") {
              active.delete(side);
              layer.clear("owner", f.holder);
            } else {
              const wanted = active.has(side) ? [light(levels[side])] : [];
              layer.lay("owner", f.holder, wanted);
            }
            const wanted = levels.filter((_, i) => active.has(i));
            expect(f.at(sharedCell)).toBe(
              wanted.length
                ? lightBlockId(Math.max(...wanted))
                : "minecraft:air",
            );
          }
        },
      ),
    );
  });

  it("performs zero block writes across arbitrary rechecks", async () => {
    await fc.assert(
      fc.property(fc.tuple(level, level), fc.array(side), (levels, checks) => {
        const f = pair();
        const lay = (i: 0 | 1) =>
          f.layers[i].lay("owner", f.holder, [light(levels[i])]);
        lay(0);
        lay(1);
        f.writes.length = 0;
        for (const i of checks) lay(i);
        expect(f.writes).toEqual([]);
      }),
    );
  });

  it("holds a weaker or equal light without writing and restores it immediately", () => {
    for (const n of [0, 8, 15]) {
      const f = pair();
      const [a, b] = f.layers;
      a.lay("a", f.holder, [light(15)]);
      f.writes.length = 0;
      b.lay("b", f.holder, [light(n)]);
      expect(b.held("b", f.holder)).toEqual([light(n)]);
      expect(f.writes).toEqual([]);
      a.clear("a", f.holder);
      expect(f.at(sharedCell)).toBe(lightBlockId(n));
      expect(f.writes).toHaveLength(n === 15 ? 0 : 1);
    }
  });

  it("leaves player blocks alone during rechecks, changed lays and clears", () => {
    const f = pair();
    for (const layer of f.layers) layer.lay("owner", f.holder, [light(8)]);
    f.blocks.set(cellKey(sharedCell), "minecraft:stone");
    f.writes.length = 0;
    for (const layer of f.layers) {
      layer.lay("owner", f.holder, [light(8)]);
      layer.lay("owner", f.holder, [light(12)]);
      layer.clear("owner", f.holder);
    }
    expect(f.writes).toEqual([]);
    expect(f.at(sharedCell)).toBe("minecraft:stone");
  });

  it("repairs air and wrong levels on recheck and on release", () => {
    for (const id of ["minecraft:air", lightBlockId(4)]) {
      const f = pair();
      const [a, b] = f.layers;
      a.lay("a", f.holder, [light(8)]);
      b.lay("b", f.holder, [light(15)]);
      f.blocks.set(cellKey(sharedCell), id);
      a.lay("a", f.holder, [light(8)]);
      expect(f.at(sharedCell)).toBe(lightBlockId(15));
      f.blocks.set(cellKey(sharedCell), id);
      b.clear("b", f.holder);
      expect(f.at(sharedCell)).toBe(lightBlockId(8));
    }
  });

  it("reports the brightest owner per dimension without arbitrating within a layer", () => {
    const f = pair();
    const [layer] = f.layers;
    const d = asDimensionId(f.dimension.id);
    const other = { ...f.holder, getDynamicProperty: () => undefined };
    layer.lay("one", f.holder, [light(15)]);
    layer.lay("two", other, [light(8)]);
    expect(layer.levelAt(d, sharedCell)).toBe(15);
    expect(layer.levelAt(d, cell(1))).toBeUndefined();
    expect(layer.levelAt(asDimensionId("nether"), sharedCell)).toBeUndefined();
    expect(f.at(sharedCell)).toBe(lightBlockId(8));
    layer.clear("two", other);
    expect(f.at(sharedCell)).toBe("minecraft:air");
  });

  it("excludes codecs without a light level even when given claims", () => {
    const f = fixture();
    const claims = new LightClaims();
    const join = vi.spyOn(claims, "join");
    const layer = new CellLayer(codec, ticks(1), claims);
    expect(join).not.toHaveBeenCalled();
    claims.join({ levelAt: () => 15 });
    layer.lay("owner", f.holder, [cell()]);
    expect(f.at(sharedCell)).toBe("test:a");
    layer.clear("owner", f.holder);
    expect(f.at(sharedCell)).toBe("minecraft:air");
  });

  it("keeps independent light placement and clearing without claims", () => {
    const f = fixture();
    const layer = new CellLayer(lightCellCodec("test:solo"), ticks(1));
    f.blocks.set(cellKey(sharedCell), lightBlockId(8));
    layer.lay("solo", f.holder, [light(8)]);
    expect(f.writes).toHaveLength(1);
    f.blocks.set(cellKey(sharedCell), lightBlockId(15));
    layer.clear("solo", f.holder);
    expect(f.at(sharedCell)).toBe(lightBlockId(15));
  });
});
