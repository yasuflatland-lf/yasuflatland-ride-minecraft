import type { Dimension } from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  asTentId,
  PITCHED_STATE,
  type TentBlock,
  type TentPlateSide,
  type TentPose,
  tentCells,
} from "../../../src/domain/camp/tent";
import { type Cell, cellKey, cellOf } from "../../../src/domain/shared/cells";
import { snapYaw } from "../../../src/domain/shared/facing";
import type { LaidCell } from "../../../src/domain/shared/laidCells";
import {
  createTentBlocks,
  TENT_CELL_CODEC,
} from "../../../src/infrastructure/camp/bedrock/tentBlocks";
import {
  isTentBlockTypeId,
  TENT_CEILING_BLOCK,
  TENT_CELLS_PROPERTY,
  TENT_FACE_STATE,
  TENT_FLAP_BLOCK,
  TENT_LANTERN_BLOCK,
  TENT_LIT_STATE,
  TENT_MATTRESS_BLOCK,
  TENT_OPEN_STATE,
  TENT_WALL_BLOCK,
} from "../../../src/infrastructure/camp/identifiers";
import {
  type CellHolder,
  savedLaidCells,
} from "../../../src/infrastructure/shared/laid/laidCells";
import { lanternCell } from "../../../src/test-pack/scenarios/support/tentContract";
import { defined } from "../../support/defined";
import {
  BlockPermutation,
  FakeDynamicProperties,
  resetFakeBedrock,
  withDynamicProperties,
} from "../../support/fakeBedrock";

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

const SAVED =
  '[{"x":110,"y":-60,"z":49,"block":{"type":"wall","face":1}},{"x":110,"y":-57,"z":50,"block":{"type":"ceiling"}}]';

it("recognizes legacy tent block names only within the add-on's tent prefix", async () => {
  await fc.assert(
    fc.property(fc.string(), (suffix) => {
      expect(isTentBlockTypeId(`yasu_ride:tent_${suffix}`)).toBe(true);
      expect(isTentBlockTypeId(`other:tent_${suffix}`)).toBe(false);
      expect(isTentBlockTypeId(`yasu_ride:roof_tent_${suffix}`)).toBe(false);
    }),
  );
  expect(isTentBlockTypeId("yasu_ride:tent")).toBe(false);
  expect(isTentBlockTypeId(undefined)).toBe(false);
});

describe("TENT_CELL_CODEC (ADR 0131)", () => {
  it("accepts the saved shape and rejects malformed cells", () => {
    for (const cell of JSON.parse(SAVED))
      expect(TENT_CELL_CODEC.isCell(TENT_CELL_CODEC.upgrade(cell))).toBe(true);
    for (const bad of [
      null,
      { x: 1, y: 2, z: 3 },
      { x: 1.5, y: 2, z: 3, block: { type: "ceiling" } },
      { x: 1, y: "2", z: 3, block: { type: "ceiling" } },
      { x: 1, y: 2, z: 3, block: { type: "wall", face: 4 } },
      { x: 1, y: 2, z: 3, block: { type: "wall" } },
      { x: 1, y: 2, z: 3, block: { type: "floor" } },
    ])
      expect(TENT_CELL_CODEC.isCell(bad)).toBe(false);
  });

  it("decodes every saved wall side into its world direction", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom([0, "-z"], [1, "+z"], [2, "-x"], [3, "+x"]),
        ([encoded, side]) => {
          const holder = {
            getDynamicProperty: () =>
              JSON.stringify([
                { x: 1, y: 2, z: 3, block: { type: "wall", face: encoded } },
              ]),
          };
          expect(savedLaidCells(holder, TENT_CELL_CODEC)[0]?.block).toEqual({
            type: "wall",
            face: side,
          });
        },
      ),
    );
  });

  it("reads the saved ceiling unchanged", () => {
    const holder = {
      getDynamicProperty: (key: string) =>
        key === TENT_CELLS_PROPERTY ? SAVED : undefined,
    };
    expect(savedLaidCells(holder, TENT_CELL_CODEC)[1]).toEqual(
      JSON.parse(SAVED)[1],
    );
  });

  it("compares the type and the face", () => {
    const wall = (face: TentPlateSide): TentBlock => ({ type: "wall", face });
    const ceiling: TentBlock = { type: "ceiling" };
    expect(TENT_CELL_CODEC.same(wall("+z"), wall("+z"))).toBe(true);
    expect(TENT_CELL_CODEC.same(wall("+z"), wall("-x"))).toBe(false);
    expect(TENT_CELL_CODEC.same(wall("+z"), ceiling)).toBe(false);
    expect(TENT_CELL_CODEC.same(ceiling, wall("-z"))).toBe(false);
    expect(TENT_CELL_CODEC.same(ceiling, { type: "ceiling" })).toBe(true);
  });

  it("names and resolves each block", () => {
    expect(TENT_CELL_CODEC.blockIdOf({ type: "wall", face: "-x" })).toBe(
      TENT_WALL_BLOCK,
    );
    expect(TENT_CELL_CODEC.blockIdOf({ type: "ceiling" })).toBe(
      TENT_CEILING_BLOCK,
    );
    TENT_CELL_CODEC.permutationOf({ type: "wall", face: "+x" });
    expect(BlockPermutation.resolve).toHaveBeenLastCalledWith(TENT_WALL_BLOCK, {
      [TENT_FACE_STATE]: 3,
    });
    TENT_CELL_CODEC.permutationOf({ type: "ceiling" });
    expect(BlockPermutation.resolve).toHaveBeenLastCalledWith(
      TENT_CEILING_BLOCK,
    );
  });

  describe("flap cells (ADR 0132)", () => {
    const FLAP_SAVED =
      '{"x":110,"y":-60,"z":48,"block":{"type":"flap","id":"front","open":false}}';
    const flap = (
      open: boolean,
      id: "front" | "left" = "front",
    ): TentBlock => ({
      type: "flap",
      id,
      open,
    });

    it("maps a flap to tent_flap with its open state", () => {
      for (const open of [false, true]) {
        expect(TENT_CELL_CODEC.blockIdOf(flap(open))).toBe(TENT_FLAP_BLOCK);
        TENT_CELL_CODEC.permutationOf(flap(open));
        expect(BlockPermutation.resolve).toHaveBeenLastCalledWith(
          TENT_FLAP_BLOCK,
          { [TENT_OPEN_STATE]: open },
        );
      }
    });

    it("accepts the saved flap shape and rejects an unknown flap or a non-boolean open", () => {
      expect(TENT_CELL_CODEC.isCell(JSON.parse(FLAP_SAVED))).toBe(true);
      const cell = (block: unknown) => ({ x: 1, y: 2, z: 3, block });
      for (const bad of [
        { type: "flap", id: "door", open: false },
        { type: "flap", id: "front", open: 0 },
        { type: "flap", id: "front" },
        { type: "flap", open: true },
      ])
        expect(TENT_CELL_CODEC.isCell(cell(bad))).toBe(false);
      // The walls and ceilings saved before this change still load.
      for (const saved of JSON.parse(SAVED))
        expect(TENT_CELL_CODEC.isCell(TENT_CELL_CODEC.upgrade(saved))).toBe(
          true,
        );
    });

    it("tells open from closed, one flap from another, and a flap from a wall", () => {
      expect(TENT_CELL_CODEC.same(flap(true), flap(true))).toBe(true);
      expect(TENT_CELL_CODEC.same(flap(true), flap(false))).toBe(false);
      expect(TENT_CELL_CODEC.same(flap(true), flap(true, "left"))).toBe(false);
      expect(
        TENT_CELL_CODEC.same(flap(false), { type: "wall", face: "+z" }),
      ).toBe(false);
      expect(
        TENT_CELL_CODEC.same({ type: "wall", face: "+z" }, flap(false)),
      ).toBe(false);
      expect(TENT_CELL_CODEC.same({ type: "ceiling" }, flap(false))).toBe(
        false,
      );
    });
  });
});

describe("tent mattress cells (ADR 0092, 0133)", () => {
  const mattress = (index: 0 | 1): TentBlock => ({ type: "mattress", index });
  const others: TentBlock[] = [
    { type: "ceiling" },
    { type: "wall", face: "-z" },
    { type: "wall", face: "+x" },
  ];

  it("names both mattresses TENT_MATTRESS_BLOCK", () => {
    expect(TENT_CELL_CODEC.blockIdOf(mattress(0))).toBe(TENT_MATTRESS_BLOCK);
    expect(TENT_CELL_CODEC.blockIdOf(mattress(1))).toBe(TENT_MATTRESS_BLOCK);
  });

  it("is the same mattress exactly when the indexes match, and never another type", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom<0 | 1>(0, 1),
        fc.constantFrom<0 | 1>(0, 1),
        fc.constantFrom(...others),
        (a, b, other) => {
          expect(TENT_CELL_CODEC.same(mattress(a), mattress(b))).toBe(a === b);
          expect(TENT_CELL_CODEC.same(mattress(a), other)).toBe(false);
          expect(TENT_CELL_CODEC.same(other, mattress(a))).toBe(false);
        },
      ),
    );
  });

  it("accepts both indexes and rejects any other", async () => {
    await fc.assert(
      fc.property(
        fc.integer(),
        fc.integer(),
        fc.integer(),
        fc.constantFrom<0 | 1>(0, 1),
        (x, y, z, index) => {
          expect(
            TENT_CELL_CODEC.isCell({ x, y, z, block: mattress(index) }),
          ).toBe(true);
        },
      ),
    );
    for (const block of [
      { type: "mattress", index: 2 },
      { type: "mattress", index: -1 },
      { type: "mattress", index: 0.5 },
      { type: "mattress" },
      { type: "mattress", index: "0" },
    ])
      expect(TENT_CELL_CODEC.isCell({ x: 0, y: 64, z: 0, block })).toBe(false);
  });

  it("reads a saved mattress cell back unchanged", () => {
    const saved = JSON.parse(
      '[{"x":3,"y":65,"z":-4,"block":{"type":"mattress","index":1}}]',
    );
    for (const cell of saved) {
      expect(TENT_CELL_CODEC.isCell(TENT_CELL_CODEC.upgrade(cell))).toBe(true);
      expect(TENT_CELL_CODEC.upgrade(cell)).toBe(cell);
    }
  });

  it("resolves a mattress with no states", () => {
    TENT_CELL_CODEC.permutationOf(mattress(0));
    expect(BlockPermutation.resolve).toHaveBeenLastCalledWith(
      TENT_MATTRESS_BLOCK,
    );
  });

  const pose: TentPose = { ...cellOf({ x: 0, y: 64, z: 0 }), yaw: snapYaw(0) };
  const id = asTentId("tent-1");
  const mattressCells = tentCells(pose, PITCHED_STATE).filter(
    (c) => c.block.type === "mattress",
  );

  function fixture(savedCells: readonly LaidCell<TentBlock>[]) {
    const blocks = new Map<string, string>();
    const at = (c: Cell) => blocks.get(cellKey(c)) ?? "minecraft:air";
    const dimension = {
      id: "minecraft:overworld",
      getBlock: (c: Cell) => ({
        get typeId() {
          return at(c);
        },
        get isAir() {
          return at(c) === "minecraft:air";
        },
        setType: (typeId: string) => blocks.set(cellKey(c), typeId),
        setPermutation: (p: { typeId: string }) =>
          blocks.set(cellKey(c), p.typeId),
      }),
    } as unknown as Dimension;
    const saved = new FakeDynamicProperties();
    saved.set(TENT_CELL_CODEC.property, JSON.stringify(savedCells));
    const holder = withDynamicProperties(
      {
        dimension,
        isValid: true,
      },
      saved,
    ) as CellHolder;
    for (const c of savedCells)
      blocks.set(cellKey(c), TENT_CELL_CODEC.blockIdOf(c.block));
    const savedNow = () =>
      JSON.parse(
        String(saved.get(TENT_CELL_CODEC.property) ?? "[]"),
      ) as LaidCell<TentBlock>[];
    return { blocks, at, holder, savedNow, layer: createTentBlocks() };
  }

  it("places the mattresses of a tent saved without them on the next lay, around a player's block", () => {
    const before = tentCells(pose, PITCHED_STATE).filter(
      (c) => c.block.type !== "mattress",
    );
    const f = fixture(before);
    const [chest, ...free] = mattressCells;
    const taken = defined(chest, "mattress cell");
    f.blocks.set(cellKey(taken), "minecraft:chest");
    f.layer.lay(id, f.holder, tentCells(pose, PITCHED_STATE));
    for (const c of free) expect(f.at(c)).toBe(TENT_MATTRESS_BLOCK);
    expect(f.at(taken)).toBe("minecraft:chest");
    const savedMattresses = f
      .savedNow()
      .filter((c) => c.block.type === "mattress");
    expect(savedMattresses).toHaveLength(3);
    expect(savedMattresses.some((c) => cellKey(c) === cellKey(taken))).toBe(
      false,
    );
  });

  it("saves wall directions using the existing numeric encoding", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(
          ["-z", 0],
          ["+z", 1],
          ["-x", 2],
          ["+x", 3],
        ) as fc.Arbitrary<[TentPlateSide, number]>,
        ([face, encoded]) => {
          const f = fixture([]);
          const cell: LaidCell<TentBlock> = {
            ...cellOf({ x: 1, y: 2, z: 3 }),
            block: { type: "wall", face },
          };
          TENT_CELL_CODEC.permutationOf(cell.block);
          expect(BlockPermutation.resolve).toHaveBeenLastCalledWith(
            TENT_WALL_BLOCK,
            { [TENT_FACE_STATE]: encoded },
          );
          f.layer.lay(id, f.holder, [cell]);
          expect(f.savedNow()).toEqual([
            { ...cell, block: { type: "wall", face: encoded } },
          ]);
          expect(savedLaidCells(f.holder, TENT_CELL_CODEC)).toEqual([cell]);
        },
      ),
    );
  });

  it("clears on take-down a mattress that is still its own, and keeps another block", () => {
    const f = fixture([]);
    f.layer.lay(id, f.holder, tentCells(pose, PITCHED_STATE));
    const [kept, ...cleared] = mattressCells;
    const replaced = defined(kept, "mattress cell");
    f.blocks.set(cellKey(replaced), "minecraft:stone");
    f.layer.lay(id, f.holder, []);
    for (const c of cleared) expect(f.at(c)).toBe("minecraft:air");
    expect(f.at(replaced)).toBe("minecraft:stone");
  });
});

describe("tent lantern cells (ADR 0134)", () => {
  it("names, resolves, and compares the lantern by lit", () => {
    expect(TENT_CELL_CODEC.blockIdOf({ type: "lantern", lit: true })).toBe(
      TENT_LANTERN_BLOCK,
    );
    for (const lit of [false, true]) {
      TENT_CELL_CODEC.permutationOf({ type: "lantern", lit });
      expect(BlockPermutation.resolve).toHaveBeenLastCalledWith(
        TENT_LANTERN_BLOCK,
        { [TENT_LIT_STATE]: lit },
      );
    }
    const on: TentBlock = { type: "lantern", lit: true };
    const off: TentBlock = { type: "lantern", lit: false };
    expect(TENT_CELL_CODEC.same(on, { type: "lantern", lit: true })).toBe(true);
    expect(TENT_CELL_CODEC.same(on, off)).toBe(false);
    expect(TENT_CELL_CODEC.same(on, { type: "ceiling" })).toBe(false);
    expect(TENT_CELL_CODEC.same({ type: "ceiling" }, off)).toBe(false);
  });

  it("accepts a lantern cell only with a boolean lit, and reads it back", () => {
    const cell = { x: 1, y: 2, z: 3, block: { type: "lantern", lit: true } };
    expect(TENT_CELL_CODEC.isCell(TENT_CELL_CODEC.upgrade(cell))).toBe(true);
    for (const lit of [undefined, 1, "true", null])
      expect(
        TENT_CELL_CODEC.isCell({ ...cell, block: { type: "lantern", lit } }),
      ).toBe(false);
    const saved = JSON.stringify([...JSON.parse(SAVED), cell]);
    expect(
      savedLaidCells({ getDynamicProperty: () => saved }, TENT_CELL_CODEC),
    ).toEqual([
      { x: 110, y: -60, z: 49, block: { type: "wall", face: "+z" } },
      JSON.parse(SAVED)[1],
      cell,
    ]);
  });

  it("relays a tent saved before the lantern: its ceiling cell there becomes the lantern", () => {
    const pose: TentPose = {
      ...cellOf({ x: 110, y: -60, z: 46 }),
      yaw: snapYaw(180),
    };
    const wanted = tentCells(pose, PITCHED_STATE);
    const key = cellKey(lanternCell(pose));
    const saved = wanted.map((c) =>
      cellKey(c) === key ? { ...c, block: { type: "ceiling" } } : c,
    );
    type Permutation = ReturnType<typeof BlockPermutation.resolve>;
    const set = new Map<string, Permutation>();
    const holder = {
      isValid: true,
      dimension: {
        id: "overworld",
        getBlock: (c: Cell) => ({
          typeId: cellKey(c) === key ? TENT_CEILING_BLOCK : TENT_WALL_BLOCK,
          isAir: false,
          setPermutation: (p: Permutation) => set.set(cellKey(c), p),
          setType: vi.fn(),
        }),
      },
      getDynamicProperty: () => JSON.stringify(saved),
      setDynamicProperty: vi.fn(),
    };
    createTentBlocks().lay(
      asTentId("t"),
      holder as unknown as CellHolder,
      wanted,
    );
    // The recheck reads every block once; only the lantern cell is replaced.
    expect([...set.keys()]).toEqual([key]);
    const permutation = set.get(key);
    expect({
      typeId: permutation?.typeId,
      states: permutation?.getAllStates(),
    }).toEqual({
      typeId: TENT_LANTERN_BLOCK,
      states: { [TENT_LIT_STATE]: false },
    });
  });
});
