import { MinecraftBlockTypes } from "@minecraft/vanilla-data";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { blockStateOf } from "../../../../src/domain/build/blockState";
import { type CellBox, cellBox } from "../../../../src/domain/build/box";
import { SCAN_STEP, WAIT_STEP } from "../../../../src/domain/build/edit/change";
import {
  isFillMaterial,
  UNSTABLE_MATERIALS,
} from "../../../../src/domain/build/edit/guard";
import type { CellRead } from "../../../../src/domain/build/terrain/fillable";
import { planFillBelow } from "../../../../src/domain/build/terrain/fillBelow";
import {
  type Cell,
  cellKey,
  cellOf,
} from "../../../../src/domain/shared/cells";
import { stone } from "../../../support/buildValues";

function fill(
  area: CellBox,
  readCell: (cell: Cell) => CellRead,
  minY = area.min.y,
) {
  return planFillBelow({
    op: "fillBelow",
    area,
    material: stone,
    range: { minY, maxY: area.max.y },
    columnTop: () => ({ kind: "empty" }),
    readCell,
  });
}

it("drains higher layers first in a fully open prism", () => {
  const area = cellBox(
    cellOf({ x: 0, y: -2, z: 0 }),
    cellOf({ x: 5, y: 3, z: 5 }),
  );
  let previous = area.max.y;
  let writes = 0;
  for (const step of fill(area, () => "open").steps) {
    if (step === SCAN_STEP) continue;
    if (step === WAIT_STEP) throw new Error("Unexpected wait");
    expect(step.cell.y).toBeLessThanOrEqual(previous);
    previous = step.cell.y;
    writes++;
  }
  expect(writes).toBe(216);
});

it("scans one seed and one probe per unloaded chunk before waiting", () => {
  const side = 2048;
  const loaded = 32;
  const area = cellBox(
    cellOf({ x: 0, y: 0, z: 0 }),
    cellOf({ x: side - 1, y: 1, z: side - 1 }),
  );
  let reads = 0;
  const plan = fill(area, ({ x, z }) => {
    reads++;
    return x < loaded && z < loaded ? "barrier" : "unreadable";
  });
  const pending = (side / 16) ** 2 - (loaded / 16) ** 2;
  const expected = loaded ** 2 + 2 * pending;
  const steps = plan.steps[Symbol.iterator]();
  expect(steps.next().value).toBe(SCAN_STEP);
  expect(reads).toBe(0);
  let scans = 1;
  while (scans < expected && steps.next().value === SCAN_STEP) scans++;
  expect(scans).toBe(expected);
  expect(steps.next().value).toBe(WAIT_STEP);
  expect(reads).toBe(expected);
  expect(plan.pendingChunks()).toBe(pending);
});

it("resumes clipped tiles under independent chunk and cell delays", () => {
  const area = cellBox(
    cellOf({ x: -19, y: -1, z: -13 }),
    cellOf({ x: 9, y: 1, z: 18 }),
  );
  const delay = fc.integer({ min: 0, max: 4 });
  fc.assert(
    fc.property(
      fc.func(delay),
      fc.func(delay),
      fc.func(fc.boolean()),
      (chunkDelay, cellDelay, barrier) => {
        function collect(delayed: boolean) {
          let round = 0;
          const written = new Set<string>();
          const plan = fill(area, (cell) => {
            const { x, y, z } = cell;
            const chunk = chunkDelay(Math.floor(x / 16), Math.floor(z / 16));
            // Interrupt the first tile after one cell even for constant schedules.
            const ready =
              y === 1 && z === 18 && x >= 8 ? 9 - x : chunk + cellDelay(cell);
            if (delayed && round < ready) return "unreadable";
            return barrier(cell) ? "barrier" : "open";
          });
          for (const step of plan.steps) {
            if (step === SCAN_STEP) continue;
            if (step === WAIT_STEP) {
              if (!delayed || ++round > 8) throw new Error("Unexpected wait");
              continue;
            }
            const key = cellKey(step.cell);
            if (written.has(key)) throw new Error("Duplicate write");
            written.add(key);
          }
          expect(plan.pendingChunks()).toBe(0);
          return written;
        }
        expect(collect(true)).toEqual(collect(false));
      },
    ),
    { numRuns: 10 },
  );
});

it("counts unprobed groups and restores only the chunks still unreadable", () => {
  const area = cellBox(
    cellOf({ x: 15, y: 0, z: 0 }),
    cellOf({ x: 16, y: 0, z: 0 }),
  );
  let loaded = false;
  const plan = fill(area, (c) =>
    loaded && c.x === 16 ? "open" : "unreadable",
  );
  const steps = plan.steps[Symbol.iterator]();
  for (const count of [0, 1, 2]) {
    expect(steps.next().value).toBe(SCAN_STEP);
    expect(plan.pendingChunks()).toBe(count);
  }
  loaded = true;
  expect(steps.next().value).toBe(SCAN_STEP);
  expect(plan.pendingChunks()).toBe(1);
  expect(steps.next().value).toBe(SCAN_STEP);
  expect(plan.pendingChunks()).toBe(1);
  expect(steps.next().value).toMatchObject({ cell: area.max });
  expect(steps.next().value).toBe(SCAN_STEP);
  expect(steps.next().value).toBe(WAIT_STEP);
  expect(plan.pendingChunks()).toBe(1);
});

it("retries an unreadable write before expanding through it", () => {
  const top = cellOf({ x: 0, y: 1, z: 0 });
  let readable = true;
  const plan = fill(
    cellBox(top, top),
    () => (readable ? "open" : "unreadable"),
    0,
  );
  const steps = plan.steps[Symbol.iterator]();
  expect(steps.next().value).toBe(SCAN_STEP);
  expect(steps.next().value).toMatchObject({ cell: top });
  readable = false;
  expect(steps.next("unreadable").value).toBe(SCAN_STEP);
  expect(plan.pendingChunks()).toBe(1);
  expect(steps.next().value).toBe(WAIT_STEP);
  readable = true;
  expect(steps.next().value).toBe(SCAN_STEP);
  expect(steps.next().value).toBe(SCAN_STEP);
  expect(steps.next().value).toMatchObject({ cell: top });
  expect(steps.next().value).toBe(SCAN_STEP);
  expect(steps.next().value).toMatchObject({ cell: { y: 0 } });
  expect(steps.next().done).toBe(true);
  expect(plan.pendingChunks()).toBe(0);
});

it("stops at a barrier placed while a scan waits for the next tick", () => {
  const top = cellOf({ x: 0, y: 1, z: 0 });
  let blocked = false;
  const steps = fill(
    cellBox(top, top),
    (cell) => (cell.y < top.y || !blocked ? "open" : "barrier"),
    0,
  ).steps[Symbol.iterator]();

  expect(steps.next().value).toBe(SCAN_STEP);
  blocked = true;
  expect(steps.next().done).toBe(true);
});

it.each([false, true])(
  "fills exactly the top-connected cells and budgets every read (delayed loading: %s)",
  async (delayed) => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 1, max: 6 }),
        fc.array(fc.boolean(), { minLength: 216, maxLength: 216 }),
        fc.record({
          x: fc.integer({ min: -20, max: 20 }),
          y: fc.integer({ min: -64, max: 20 }),
          z: fc.integer({ min: -20, max: 20 }),
        }),
        fc.array(fc.integer({ min: 0, max: 6 }), {
          minLength: 216,
          maxLength: 216,
        }),
        (w, h, d, flags, origin, schedule) => {
          const ready = new Map<string, number>();
          const cells: Cell[] = [];
          const open = new Set<string>();
          for (let y = 0; y < h; y++)
            for (let z = 0; z < d; z++)
              for (let x = 0; x < w; x++) {
                const cell = cellOf({
                  x: origin.x + x,
                  y: origin.y + y,
                  z: origin.z + z,
                });
                if (flags[cells.length]) open.add(cellKey(cell));
                ready.set(
                  cellKey(cell),
                  delayed ? (schedule[cells.length] as number) : 0,
                );
                cells.push(cell);
              }
          // Independent fixed-point connectivity oracle, without traversal indices.
          const reachable = new Set(
            cells
              .filter((c) => c.y === origin.y + h - 1 && open.has(cellKey(c)))
              .map(cellKey),
          );
          let previous = -1;
          while (previous !== reachable.size) {
            previous = reachable.size;
            for (const c of cells)
              if (
                open.has(cellKey(c)) &&
                cells.some(
                  (n) =>
                    reachable.has(cellKey(n)) &&
                    Math.abs(c.x - n.x) +
                      Math.abs(c.y - n.y) +
                      Math.abs(c.z - n.z) ===
                      1,
                )
              )
                reachable.add(cellKey(c));
          }
          const reads = new Set<string>();
          const written = new Set<string>();
          let scans = 0;
          const area = cellBox(
            cellOf(origin),
            cellOf({
              x: origin.x + w - 1,
              y: origin.y + h - 1,
              z: origin.z + d - 1,
            }),
          );
          let round = 0;
          let readCount = 0;
          const plan = fill(area, (c) => {
            const key = cellKey(c);
            expect(++readCount).toBe(scans);
            if (!delayed) expect(reads.has(key)).toBe(false);
            reads.add(key);
            const available = ready.get(key);
            if (available === undefined) throw new Error("Read outside prism");
            if (available > round) return "unreadable";
            return open.has(key) && !written.has(key) ? "open" : "barrier";
          });
          for (const step of plan.steps) {
            if (step === SCAN_STEP) {
              scans++;
              continue;
            }
            if (step === WAIT_STEP) {
              expect(plan.pendingChunks()).toBeGreaterThan(0);
              expect(round++).toBeLessThan(6);
              continue;
            }
            expect(ready.get(cellKey(step.cell))).toBeLessThanOrEqual(round);
            expect(open.has(cellKey(step.cell))).toBe(true);
            expect(written.has(cellKey(step.cell))).toBe(false);
            expect(step.after).toEqual(stone);
            written.add(cellKey(step.cell));
          }
          expect(written).toEqual(reachable);
          expect(scans).toBe(readCount);
          expect(plan.pendingChunks()).toBe(0);
        },
      ),
    );
  },
);

it.each([
  ["slope", 6, 5, (x: number, y: number) => y >= x, 15],
  [
    "large cavern with a narrow opening",
    8,
    6,
    (x: number, y: number) => y < 4 || x === 0,
    34,
  ],
  [
    "shaft with a long side passage",
    20,
    6,
    (x: number, y: number) => x === 0 || y === 1,
    25,
  ],
  [
    "upward pocket behind an overhang",
    6,
    6,
    (x: number, y: number) => x === 0 || y === 0 || (x >= 3 && y < 5),
    23,
  ],
] as const)("fills a %s", (_name, w, h, open, count) => {
  const area = cellBox(
    cellOf({ x: 0, y: 0, z: 0 }),
    cellOf({ x: w - 1, y: h - 1, z: 0 }),
  );
  const writes = [
    ...fill(area, (c) => (open(c.x, c.y) ? "open" : "barrier")).steps,
  ].filter((s) => s !== SCAN_STEP);
  expect(writes).toHaveLength(count);
});

it("refuses falling and supported materials while accepting stable full blocks", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(
        "sand",
        "red_sand",
        "gravel",
        "suspicious_sand",
        "suspicious_gravel",
        "anvil",
        "chipped_anvil",
        "damaged_anvil",
        "dragon_egg",
        "pointed_dripstone",
        "scaffolding",
        "snow_layer",
        "torch",
        "soul_torch",
        "poppy",
        "oak_sapling",
        "short_grass",
        "redstone_wire",
        "rail",
        "wooden_door",
        "moss_carpet",
      ),
      (name) => {
        expect(isFillMaterial(blockStateOf(`minecraft:${name}`))).toBe(false);
      },
    ),
  );
  for (const color of [
    "white",
    "orange",
    "magenta",
    "light_blue",
    "yellow",
    "lime",
    "pink",
    "gray",
    "light_gray",
    "cyan",
    "purple",
    "blue",
    "brown",
    "green",
    "red",
    "black",
  ]) {
    expect(
      isFillMaterial(blockStateOf(`minecraft:${color}_concrete_powder`)),
    ).toBe(false);
    expect(isFillMaterial(blockStateOf(`minecraft:${color}_carpet`))).toBe(
      false,
    );
  }
  for (const name of [
    "stone",
    "dirt",
    "glass",
    "oak_planks",
    "tube_coral_block",
    "sea_lantern",
    "packed_ice",
    "blue_ice",
  ])
    expect(isFillMaterial(blockStateOf(`minecraft:${name}`))).toBe(true);
});

it("uses only vanilla block IDs in the unstable material list", () => {
  const vanilla = new Set<string>(Object.values(MinecraftBlockTypes));
  expect([...UNSTABLE_MATERIALS].filter((id) => !vanilla.has(id))).toEqual([]);
});

it("refuses vanilla support-dependent families and Bedrock-specific IDs", () => {
  const ids = Object.values(MinecraftBlockTypes).filter((id) =>
    /(?:_candle(?:_cake)?|:candle(?:_cake)?|:cake|:bed|:straw_bed|_banner|:cave_vines.*|:chorus_.*|_coral(?:_wall)?_fan|_coral|copper_(?:torch|lantern)|:colored_torch_.*|:poplar_(?:door|button|pressure_plate|sapling)|:wooden_(?:door|button|pressure_plate)|:trip_wire|:portal|:bubble_column|:(?:frosted_)?ice|:(?:sticky_)?piston_arm_collision|_leaves(?:_flowered)?|_(?:standing|wall|hanging)_sign|_amethyst_bud)$/.test(
      id,
    ),
  );
  for (const id of ids)
    expect(isFillMaterial(blockStateOf(id)), id).toBe(false);
});
