import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  BlockPermutation,
  FakeDynamicProperties,
  FakeEvents,
  fakeBedrock,
  fakeBedrockModule,
  fireScriptEvent,
  ItemStack,
  resetFakeBedrock,
  withDynamicProperties,
} from "./index";

it("accepts 32,767 bytes and preserves the value when one more byte is rejected", () => {
  const world = withDynamicProperties({});
  const value = "a".repeat(32_767);
  world.setDynamicProperty("key", value);
  expect(world.getDynamicProperty("key")).toBe(value);
  expect(() => world.setDynamicProperty("key", `${value}a`)).toThrow(Error);
  expect(world.getDynamicProperty("key")).toBe(value);
});

it("counts UTF-8 bytes for three-byte characters", () => {
  const world = withDynamicProperties({});
  const value = "\u0800".repeat(10_922);
  world.setDynamicProperty("key", value);
  expect(world.getDynamicProperty("key")).toBe(value);
  expect(() => world.setDynamicProperty("other", `${value}\u0800`)).toThrow(
    Error,
  );
  expect(world.getDynamicPropertyIds()).toEqual(["key"]);
});

it("tracks reads, writes and deletions in key order", () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.tuple(
          fc.constantFrom("set", "delete", "get"),
          fc.constantFrom("a", "b", "c"),
          fc.string(),
        ),
      ),
      (steps) => {
        const store = new FakeDynamicProperties();
        const model = new Map<string, string>();
        for (const [op, key, value] of steps) {
          if (op === "set") {
            store.set(key, value);
            model.set(key, value);
          }
          if (op === "delete") {
            store.set(key, undefined);
            model.delete(key);
          }
          expect(store.ids()).toEqual([...model.keys()]);
          for (const id of [key, ...model.keys()])
            expect(store.get(id)).toBe(model.get(id));
        }
      },
    ),
  );
});

it("rejects exactly oversized or malformed strings without changing the store", () => {
  const boundary = fc
    .constantFrom(
      ["a", 32_767] as const,
      ["\u0800", 10_922] as const,
      ["\u{10000}", 8_191] as const,
    )
    .chain(([unit, count]) =>
      fc.integer({ min: count - 1, max: count + 2 }).map((n) => unit.repeat(n)),
    );
  fc.assert(
    fc.property(
      fc.oneof(
        fc.string({ unit: "binary" }),
        boundary,
        fc.string().map((s) => `${s}\ud800`),
      ),
      (value) => {
        const store = new FakeDynamicProperties();
        store.set("id", "old");
        if (
          Buffer.byteLength(value) > 32_767 ||
          Buffer.from(value).toString() !== value
        ) {
          expect(() => store.set("id", value)).toThrow();
          expect(store.get("id")).toBe("old");
          expect(store.writes).toEqual([{ id: "id", value: "old" }]);
        } else {
          store.set("id", value);
          expect(store.get("id")).toBe(value);
        }
      },
    ),
  );
});

it("round-trips lore and includes it in stack equality", () => {
  fc.assert(
    fc.property(fc.array(fc.string()), (lore) => {
      const stack = new ItemStack("test:item");
      const other = new ItemStack("test:item");
      expect(stack.getLore()).toEqual([]);
      stack.setLore(lore);
      other.setLore([...lore, "extra"]);
      expect(stack).not.toEqual(other);
      expect(stack.getLore()).toEqual(lore);
      expect(stack.getLore()).not.toBe(stack.getLore());
    }),
  );
});

it("records only accepted writes and recovers after the requested failures", () => {
  fc.assert(
    fc.property(
      fc.string(),
      fc.string(),
      fc.integer({ min: 0, max: 5 }),
      (id, value, count) => {
        const item = new ItemStack("test:item");
        const error = new Error("unavailable");
        item.properties.failNextSets(count, error);
        for (let i = 0; i < count; i++)
          expect(() => item.setDynamicProperty(id, value)).toThrow(error);
        expect(item.getDynamicPropertyIds()).toEqual([]);
        item.setDynamicProperty(id, value);
        expect(item.properties.totalByteCount()).toBe(
          Buffer.byteLength(id) + Buffer.byteLength(value),
        );
        item.setDynamicProperty(id, undefined);
        expect(item.properties.writes).toEqual([
          { id, value },
          { id, value: undefined },
        ]);
        expect(item.properties.totalByteCount()).toBe(0);
      },
    ),
  );
});

it("matches permutations by type and the requested subset of states", () => {
  fc.assert(
    fc.property(fc.string(), fc.boolean(), (typeId, open) => {
      const permutation = BlockPermutation.resolve(typeId, { open, height: 5 });
      expect(permutation.matches(typeId)).toBe(true);
      expect(permutation.matches(typeId, { open })).toBe(true);
      expect(permutation.matches(typeId, { open: !open })).toBe(false);
      expect(permutation.matches(`${typeId}_other`)).toBe(false);
      expect(permutation.getState("open")).toBe(open);
      expect(permutation.getAllStates()).toEqual({ open, height: 5 });
    }),
  );
});

const path = "system.afterEvents.scriptEventReceive";
it("fires only active subscriptions in order", () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.tuple(
          fc.constantFrom("subscribe", "unsubscribe", "fire"),
          fc.integer({ min: 0, max: 4 }),
        ),
      ),
      (steps) => {
        const events = new FakeEvents();
        const signal = events.signal(path);
        const calls: number[] = [];
        const callbacks = new Map<number, () => void>();
        for (const [op, id] of steps) {
          const handler = callbacks.get(id);
          if (op === "subscribe" && !handler) {
            const fn = () => {
              calls.push(id);
            };
            callbacks.set(id, fn);
            expect(signal.subscribe(fn)).toBe(fn);
          }
          if (op === "unsubscribe" && handler) {
            signal.unsubscribe(handler);
            callbacks.delete(id);
          }
          if (op === "fire") {
            calls.length = 0;
            if (callbacks.size) events.fire(path, {});
            else expect(() => events.fire(path, {})).toThrow();
            expect(calls).toEqual([...callbacks.keys()]);
          }
          expect(events.handlers(path)).toEqual([...callbacks.values()]);
        }
      },
    ),
  );
});

it("throws on an empty path", () => {
  expect(() => new FakeEvents().fire(path, {})).toThrow();
});
it("resets properties, events, ticks and stubs", () => {
  const { world, events, system } = fakeBedrock;
  world.setDynamicProperty("a", 1);
  const received: unknown[] = [];
  const { subscribe } = events.signal(path);
  subscribe((event: unknown) => received.push(event));
  fireScriptEvent(events, "test:id");
  expect(received).toEqual([
    { id: "test:id", message: "", sourceType: "Server" },
  ]);
  BlockPermutation.resolve("test:block");
  fakeBedrock.tick = 2;
  world.getEntity.mockReturnValue("entity")();
  resetFakeBedrock();
  expect(system.currentTick).toBe(0);
  expect(world.getDynamicPropertyIds()).toEqual([]);
  expect(events.handlers(path)).toEqual([]);
  expect(subscribe).not.toHaveBeenCalled();
  expect(BlockPermutation.resolve).not.toHaveBeenCalled();
  expect(world.setDynamicProperty).not.toHaveBeenCalled();
  expect(world.getEntity).not.toHaveBeenCalled();
  expect(world.getEntity()).toBeUndefined();
});
it("allows extra module members to override defaults", () => {
  expect(fakeBedrockModule({ world: 42 }).world).toBe(42);
});
