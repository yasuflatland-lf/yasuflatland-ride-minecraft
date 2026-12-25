import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { toSnapshot } from "../../../src/domain/warp/snapshot";
import type { WarpPoint } from "../../../src/domain/warp/warpPoint";
import {
  emptyRegistry,
  type WarpRegistry,
} from "../../../src/domain/warp/warpRegistry";
import { DynamicPropertyWarpRegistryStore } from "../../../src/infrastructure/warp/persistence/dynamicPropertyWarpRegistryStore";
import { point, registry } from "../../domain/warp/arbitraries";

import { DYNAMIC_PROPERTY_STRING_MAX_BYTES } from "../../support/dynamicProperties";

const game = await vi.hoisted(async () => {
  const { fakeDynamicProperties } = await import(
    "../../support/dynamicProperties"
  );
  return fakeDynamicProperties();
});
vi.mock("@minecraft/server", () => ({ world: game }));

const COUNT = "yasu_build:warp_registry:count";
const chunkKey = (bank: number, index: number) =>
  `yasu_build:warp_registry:${bank}:${index}`;
const saved = game.values;

beforeEach(() => {
  vi.resetAllMocks();
  saved.clear();
});

it("reads lazily and reloads properties on every call", () => {
  const store = new DynamicPropertyWarpRegistryStore();
  expect(game.getDynamicProperty).not.toHaveBeenCalled();
  saved.set(chunkKey(0, 0), "orphaned chunk");
  expect(store.load()).toEqual(emptyRegistry());
  expect(game.getDynamicProperty).toHaveBeenCalledExactlyOnceWith(COUNT);
  saved.set(COUNT, "0:1");
  expect(store.load()).toBeUndefined();
  saved.set(chunkKey(0, 0), JSON.stringify(toSnapshot(emptyRegistry())));
  expect(store.load()).toEqual(emptyRegistry());
});

it("round trips registries through world properties", async () => {
  await fc.assert(
    fc.property(registry, (reg) => {
      const store = new DynamicPropertyWarpRegistryStore();
      store.save(reg);
      expect(new DynamicPropertyWarpRegistryStore().load()).toEqual(reg);
    }),
  );
});

it("rejects invalid counts, missing chunks, non-string chunks and invalid snapshots", () => {
  const store = new DynamicPropertyWarpRegistryStore();
  for (const count of [
    1,
    "1",
    "2:1",
    "0:-1",
    "0:01",
    "0:1.5",
    "0:",
    true,
    -1,
    NaN,
    `0:${2 ** 53}`,
  ]) {
    saved.set(COUNT, count);
    expect(store.load()).toBeUndefined();
  }
  saved.set(COUNT, "0:1");
  for (const raw of [
    undefined,
    123,
    true,
    {},
    "{",
    "null",
    '{"version":2,"points":[]}',
  ]) {
    saved.set(chunkKey(0, 0), raw);
    expect(store.load()).toBeUndefined();
  }
  saved.set(COUNT, "1:2");
  saved.set(chunkKey(1, 0), JSON.stringify(toSnapshot(emptyRegistry())));
  expect(store.load()).toBeUndefined();
});

it("writes bounded chunks before the count and removes the old bank afterwards", async () => {
  await fc.assert(
    fc.property(point, (p) => {
      saved.clear();
      game.setDynamicProperty.mockClear();
      const store = new DynamicPropertyWarpRegistryStore();
      const reg = { points: [{ ...p, owner: "\u0800".repeat(70_000) }] };
      store.save(reg);
      const calls = game.setDynamicProperty.mock.calls;
      const chunkCalls = calls.slice(0, -1);
      expect(chunkCalls.length).toBeGreaterThan(1);
      for (const [index, [key, value]] of chunkCalls.entries()) {
        expect(key).toBe(chunkKey(0, index));
        if (typeof value !== "string") throw new Error("expected string chunk");
        expect(value.length).toBeLessThanOrEqual(10_000);
        expect(Buffer.byteLength(value, "utf8")).toBeLessThanOrEqual(
          DYNAMIC_PROPERTY_STRING_MAX_BYTES,
        );
      }
      expect(calls.at(-1)).toEqual([COUNT, `0:${chunkCalls.length}`]);
      expect(store.load()).toEqual(reg);
      game.setDynamicProperty.mockClear();
      saved.set(chunkKey(1, 9), "orphan");
      const obsolete = [...saved.keys()].filter((key) => key !== COUNT);
      store.save(emptyRegistry());
      const writes = game.setDynamicProperty.mock.calls;
      expect(writes.slice(0, 2)).toEqual([
        [chunkKey(1, 0), JSON.stringify(toSnapshot(emptyRegistry()))],
        [COUNT, "1:1"],
      ]);
      expect(writes.slice(2)).toEqual(
        expect.arrayContaining(obsolete.map((key) => [key, undefined])),
      );
      expect(saved.size).toBe(2);
      expect(store.load()).toEqual(emptyRegistry());
    }),
    { numRuns: 10 },
  );
});

const attempt = fc.record({
  extraChunks: fc.integer({ min: 0, max: 4 }),
  // Five chunks per bank plus the count, with room for an unused index.
  failAt: fc.option(fc.integer({ min: 0, max: 11 })),
});
const saves = fc.tuple(
  point,
  fc.array(attempt, { minLength: 1, maxLength: 7 }),
  fc.integer({ min: 0, max: 4 }),
);

function saveWithFailure(
  store: DynamicPropertyWarpRegistryStore,
  reg: WarpRegistry,
  failAt: number | null,
) {
  const write = game.setDynamicProperty.getMockImplementation();
  if (!write) throw new Error("missing fake write");
  let index = 0;
  let published = false;
  game.setDynamicProperty.mockImplementation((key, value) => {
    if (index++ === failAt) throw new Error("write failed");
    write(key, value);
    if (key === COUNT) published = true;
  });
  try {
    store.save(reg);
  } catch (error) {
    expect(published).toBe(false);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ message: "write failed" });
    return false;
  } finally {
    game.setDynamicProperty.mockImplementation(write);
  }
  expect(published).toBe(true);
  return true;
}

function runSaves(
  [base, attempts, finalSize]: [
    WarpPoint,
    { extraChunks: number; failAt: number | null }[],
    number,
  ],
  checkReads: boolean,
) {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    saved.clear();
    const store = new DynamicPropertyWarpRegistryStore();
    let published = { points: [{ ...base, owner: "initial".repeat(3000) }] };
    saveWithFailure(store, published, null);
    if (checkReads) expect(store.load()).toEqual(published);
    for (const [i, { extraChunks, failAt }] of [
      ...attempts,
      { extraChunks: finalSize, failAt: null },
    ].entries()) {
      const reg = {
        points: [
          { ...base, owner: String(i) + "x".repeat(extraChunks * 10_000) },
        ],
      };
      if (saveWithFailure(store, reg, failAt)) published = reg;
      if (checkReads) expect(store.load()).toEqual(published);
    }
    return published;
  } finally {
    warn.mockRestore();
  }
}

it("a successful save leaves only the published chunks", async () => {
  await fc.assert(
    fc.property(saves, (sequence) => {
      const published = runSaves(sequence, false);
      const [bank, count] = String(saved.get(COUNT)).split(":").map(Number);
      if (bank === undefined || count === undefined)
        throw new Error("missing publication");
      expect(new Set(saved.keys())).toEqual(
        new Set([
          COUNT,
          ...Array.from({ length: count }, (_, i) => chunkKey(bank, i)),
        ]),
      );
      expect(new DynamicPropertyWarpRegistryStore().load()).toEqual(published);
    }),
  );
});

it("a failed save keeps the last published registry readable", async () => {
  await fc.assert(
    fc.property(saves, (sequence) => {
      runSaves(sequence, true);
    }),
  );
});

it("removes orphans in both banks and preserves unrelated properties", () => {
  const store = new DynamicPropertyWarpRegistryStore();
  store.save(emptyRegistry());
  saved.set(chunkKey(0, 5), "orphan");
  saved.set(chunkKey(1, 1), "orphan");
  const unrelated = `${chunkKey(0, 5)}:other`;
  saved.set(unrelated, true);
  store.save(emptyRegistry());
  expect(new Set(saved.keys())).toEqual(
    new Set([COUNT, chunkKey(1, 0), unrelated]),
  );
});

it.each(["listing", "deleting"])(
  "logs a failure while %s chunks and retries on the next save",
  (step) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const store = new DynamicPropertyWarpRegistryStore();
      saved.set(chunkKey(0, 3), "orphan");
      if (step === "listing") {
        game.getDynamicPropertyIds.mockImplementationOnce(() => {
          throw new Error("listing failed");
        });
      }
      saveWithFailure(store, emptyRegistry(), step === "deleting" ? 2 : null);
      expect(warn).toHaveBeenCalledOnce();
      expect(saved.get(COUNT)).toBe("0:1");
      expect(store.load()).toEqual(emptyRegistry());
      expect(saved.has(chunkKey(0, 3))).toBe(true);
      store.save(emptyRegistry());
      expect(new Set(saved.keys())).toEqual(new Set([COUNT, chunkKey(1, 0)]));
    } finally {
      warn.mockRestore();
    }
  },
);
