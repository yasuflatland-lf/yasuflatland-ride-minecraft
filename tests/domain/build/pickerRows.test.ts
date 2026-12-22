import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { pickerRows } from "../../../src/domain/build/placer/pickerRows";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { structureHandle } from "../../../src/domain/build/structure/handle";

function info(id: string) {
  return { name: structureHandle(id), size: { x: 1, y: 2, z: 3 } };
}

it("keeps the first catalog entries in order up to the limit regardless of volume", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 0, max: 120 }), (length) => {
      const entries = Array.from({ length }, (_, i) => ({
        name: structureHandle(`house:${length - i}`),
        size: { x: 64, y: 384, z: 64 },
      }));
      expect(
        pickerRows({
          engine: entries,
          announced: [],
          typed: [],
          resolve: () => undefined,
        }),
      ).toEqual(entries.slice(0, BUILD_SPEC.placerListLimit));
    }),
  );
});

it("appends only distinct, resolvable typed names in memory order up to the limit", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: BUILD_SPEC.placerListLimit }),
      (length) => {
        const entries = Array.from({ length }, (_, index) =>
          info(String(index)),
        );
        const rows = pickerRows({
          engine: entries,
          announced: [],
          typed: ["0", "z", "gone", "z", "a"].map(structureHandle),
          resolve: (name) => (name === "gone" ? undefined : info(name)),
        });
        expect(rows).toEqual(
          [...entries, info("z"), info("a")].slice(
            0,
            BUILD_SPEC.placerListLimit,
          ),
        );
      },
    ),
  );
});

it.each([BUILD_SPEC.placerListLimit, BUILD_SPEC.placerListLimit + 1])(
  "does not resolve typed names when the catalog has %i entries",
  (length) => {
    const engine = Array.from({ length }, (_, index) => ({
      name: structureHandle(String(index)),
      size: { x: 1, y: 2, z: 3 },
    }));
    const resolve = vi.fn(() => undefined);
    expect(
      pickerRows({
        engine,
        announced: [],
        typed: [structureHandle("house:a")],
        resolve,
      }),
    ).toEqual(engine.slice(0, BUILD_SPEC.placerListLimit));
    expect(resolve).not.toHaveBeenCalled();
  },
);

it("does not resolve a typed name that is already listed", () => {
  const entry = {
    name: structureHandle("house:a"),
    size: { x: 1, y: 2, z: 3 },
  };
  const resolve = vi.fn(() => undefined);
  expect(
    pickerRows({
      engine: [entry],
      announced: [],
      typed: [entry.name],
      resolve,
    }),
  ).toEqual([entry]);
  expect(resolve).not.toHaveBeenCalled();
});

function packNames(length: number, namespace = "pack") {
  return Array.from(
    { length },
    (_, i) => `${namespace}:${String(i).padStart(3, "0")}`,
  );
}

it("lists resolvable announced names with the engine rows in name order", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 60 }),
      fc.integer({ min: 0, max: 150 }).chain((count) => {
        const names = packNames(count);
        return fc.subarray(names).map((resolvable) => ({ names, resolvable }));
      }),
      (length, { names, resolvable }) => {
        const engine = Array.from({ length }, (_, i) => `mystructure:${i}`);
        const rows = pickerRows({
          engine: Object.freeze(engine.map(info)),
          announced: Object.freeze([...names].reverse()),
          typed: [],
          resolve: (name) =>
            resolvable.includes(name) ? info(name) : undefined,
        });
        const expected = [
          ...engine.slice(0, BUILD_SPEC.placerListLimit),
          ...resolvable.slice(0, BUILD_SPEC.placerAnnouncedListLimit),
        ];
        if (names.length > 0) expected.sort();
        expect(rows).toEqual(expected.map(info));
      },
    ),
  );
});

it("engine and typed rows are the rows without announcements", async () => {
  const names = fc.subarray(
    Array.from({ length: 60 }, (_, i) => `mystructure:${i}`).sort(),
  );
  await fc.assert(
    fc.property(
      names,
      fc.shuffledSubarray(
        Array.from({ length: 64 }, (_, i) => `mystructure:${i}`),
      ),
      fc.shuffledSubarray(packNames(150)),
      (engine, typed, announced) => {
        const input = {
          engine: engine.map(info),
          typed: Object.freeze(typed.map(structureHandle)),
          resolve: info,
        };
        const rows = pickerRows({ ...input, announced });
        expect(rows.filter((row) => !row.name.startsWith("pack:"))).toEqual(
          pickerRows({ ...input, announced: [] }),
        );
      },
    ),
  );
});

it("stops resolving after 100 announced rows", () => {
  const resolve = vi.fn(info);
  pickerRows({ engine: [], typed: [], announced: packNames(400), resolve });
  expect(resolve).toHaveBeenCalledTimes(100);
});

it("an unresolvable announced name uses no row", () => {
  const names = packNames(100);
  const announced = [...packNames(100, "missing"), ...names];
  expect(
    pickerRows({
      engine: [],
      typed: [],
      announced,
      resolve: (name) => (name.startsWith("missing:") ? undefined : info(name)),
    }),
  ).toEqual(names.map(info));
});

const cabin = info("mystructure:cabin");

it("a bare announced name that resolves to an engine row appears once", () => {
  expect(
    pickerRows({
      engine: [cabin],
      typed: [],
      announced: ["cabin"],
      resolve: () => cabin,
    }),
  ).toEqual([cabin]);
});

it("two announced names that resolve to the same structure appear once", () => {
  expect(
    pickerRows({
      engine: [],
      typed: [],
      announced: ["cabin", "mystructure:cabin"],
      resolve: () => cabin,
    }),
  ).toEqual([cabin]);
});

it("an announced name that was also typed appears once among the main rows and leaves the typed budget alone", () => {
  const engine = Array.from({ length: 39 }, (_, i) => `mystructure:${i}`)
    .sort()
    .map(info);
  const resolve = vi.fn(info);
  expect(
    pickerRows({
      engine,
      typed: ["pack:a", "other:t"].map(structureHandle),
      announced: ["pack:a"],
      resolve,
    }),
  ).toEqual([...engine, info("pack:a"), info("other:t")]);
  expect(resolve.mock.calls).toEqual([["pack:a"], ["other:t"]]);
});
