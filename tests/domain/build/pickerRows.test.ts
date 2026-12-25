import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { pickerRows } from "../../../src/domain/build/placer/pickerRows";
import { parseStructureName } from "../../../src/domain/build/placer/structureName";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { structureHandle } from "../../../src/domain/build/structure/handle";

function info(id: string) {
  return { name: structureHandle(id), size: { x: 1, y: 2, z: 3 } };
}

it("sorts the first engine rows and announcements by name regardless of volume", async () => {
  await fc.assert(
    fc.property(
      fc.shuffledSubarray(worldNames(3 * BUILD_SPEC.placerListLimit)),
      fc.shuffledSubarray(packNames(BUILD_SPEC.placerAnnouncedListLimit), {
        minLength: 1,
      }),
      (ids, names) => {
        const engine = ids.map((id) => ({
          name: structureHandle(id),
          size: { x: 64, y: 384, z: 64 },
        }));
        const kept = engine.slice(0, BUILD_SPEC.placerListLimit);
        for (const announced of [[], names]) {
          const rows = pickerRows({
            engine,
            announced,
            typed: [],
            resolve: info,
          });
          const expected = [...kept, ...announced.map(info)];
          expect(rows.map((row) => row.name)).toEqual(
            expected.map((row) => row.name).sort(),
          );
          expect(rows).toEqual(expect.arrayContaining(expected));
        }
      },
    ),
  );
});

it("appends only distinct, resolvable typed names in memory order up to the limit", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: BUILD_SPEC.placerListLimit }),
      (length) => {
        const entries = Array.from({ length }, (_, index) => String(index))
          .sort()
          .map(info);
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
    const engine = Array.from({ length }, (_, index) => String(index))
      .sort()
      .map(info);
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
  const entry = info("house:a");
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

function worldNames(length: number) {
  return Array.from({ length }, (_, i) => `mystructure:${i}`);
}

function announcedName(raw: string) {
  const name = parseStructureName(raw);
  if (!name) throw new Error(`Invalid fixture name: ${raw}`);
  return name;
}

function packNames(length: number, namespace = "pack") {
  return Array.from({ length }, (_, i) =>
    announcedName(`${namespace}:${String(i).padStart(3, "0")}`),
  );
}

it("lists resolvable announced names with the engine rows in name order", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 60 }),
      fc.integer({ min: 0, max: 150 }).chain((count) => {
        const split = Math.floor(count / 2);
        const sorted = [
          ...packNames(split, "alpha"),
          ...packNames(count - split),
        ];
        return fc.record({
          names: fc.shuffledSubarray(sorted, {
            minLength: count,
            maxLength: count,
          }),
          resolvable: fc.subarray(sorted),
        });
      }),
      (length, { names, resolvable }) => {
        const engine = worldNames(length);
        const rows = pickerRows({
          engine: Object.freeze(engine.map(info)),
          announced: Object.freeze(names),
          typed: Object.freeze([]),
          resolve: (name) =>
            resolvable.some((id) => id === name) ? info(name) : undefined,
        });
        const expected = [
          ...engine.slice(0, BUILD_SPEC.placerListLimit),
          ...resolvable.slice(0, BUILD_SPEC.placerAnnouncedListLimit),
        ];
        expected.sort();
        expect(rows).toEqual(expected.map(info));
      },
    ),
  );
});

it("engine and typed rows are the rows without announcements", async () => {
  await fc.assert(
    fc.property(
      fc.subarray(worldNames(60).sort()),
      fc.shuffledSubarray(worldNames(64)),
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

it("lists engine names cut at row 40 when announced, and already listed names use no announced row", () => {
  expect(
    pickerRows({
      engine: packNames(100).map(info),
      announced: packNames(150),
      typed: [],
      resolve: info,
    }),
  ).toEqual(packNames(140).map(info));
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
      announced: [announcedName("cabin")],
      resolve: () => cabin,
    }),
  ).toEqual([cabin]);
});

it("two announced names that resolve to the same structure appear once", () => {
  expect(
    pickerRows({
      engine: [],
      typed: [],
      announced: ["cabin", "mystructure:cabin"].map(announcedName),
      resolve: () => cabin,
    }),
  ).toEqual([cabin]);
});

it("an announced name that was also typed appears once among the main rows and leaves the typed budget alone", () => {
  const engine = worldNames(39).sort().map(info);
  const resolve = vi.fn(info);
  expect(
    pickerRows({
      engine,
      typed: ["pack:a", "other:t"].map(structureHandle),
      announced: [announcedName("pack:a")],
      resolve,
    }),
  ).toEqual([...engine, info("pack:a"), info("other:t")]);
  expect(resolve.mock.calls).toEqual([["pack:a"], ["other:t"]]);
});
