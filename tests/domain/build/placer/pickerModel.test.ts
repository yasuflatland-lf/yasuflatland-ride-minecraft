import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import {
  packRows,
  pickerFirstStep,
} from "../../../../src/domain/build/placer/pickerModel";
import {
  packOf,
  parseStructureName,
} from "../../../../src/domain/build/placer/structureName";
import { structureHandle } from "../../../../src/domain/build/structure/handle";

function info(id: string) {
  return { name: structureHandle(id), size: { x: 1, y: 2, z: 3 } };
}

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

it("groups bare names and uses only the first namespace separator", () => {
  expect(packOf("cabin")).toBe("mystructure");
  expect(packOf("house:a:b")).toBe("house");
});

it("keeps every structure in two full maker packs reachable", () => {
  const a = packNames(100, "a");
  const b = packNames(100, "b");
  const input = {
    engine: [],
    announced: [...b, ...a],
    typed: [],
    resolve: info,
  };
  expect(pickerFirstStep(input).packs).toEqual(["a", "b"]);
  expect(packRows(input, "a")).toEqual(a.map(info));
  expect(packRows(input, "b")).toEqual(b.map(info));
});

it("sorts before limiting packs and never resolves even overflow announcements on opening", () => {
  const packs = Array.from({ length: 41 }, (_, i) => `p${100 + i}`);
  const announced = packs.map((pack) => announcedName(`${pack}:a`)).reverse();
  const resolve = vi.fn(info);
  expect(
    pickerFirstStep({
      announced,
      engine: [info("p140:b")],
      typed: announced.map(structureHandle),
      resolve,
    }),
  ).toEqual({ packs: packs.slice(0, 40), direct: [info("p140:b")], typed: [] });
  expect(resolve).not.toHaveBeenCalled();
});

it("partitions engine, typed and announced names without resolving packs on opening", async () => {
  const namespaces = ["z", "mystructure", "b", "a", "h", "k"];
  await fc.assert(
    fc.property(
      fc.shuffledSubarray(namespaces, { minLength: 1 }),
      fc.integer({ min: 1, max: 130 }),
      fc.shuffledSubarray(worldNames(75).map((name) => `world:${name}`)),
      fc.shuffledSubarray(["t:a", "t:b", "t:c", "t:gone"]),
      (packs, count, direct, remembered) => {
        const announced = packs.flatMap((pack) => packNames(count, pack));
        if (packs.includes("mystructure"))
          announced.push(announcedName("cabin"));
        const shared = packs.flatMap((pack) => [
          `${pack}:000`,
          `${pack}:extra`,
        ]);
        const resolve = vi.fn((name: string) =>
          name.endsWith("gone") || name.endsWith("7")
            ? undefined
            : info(name === "cabin" ? "mystructure:cabin" : name),
        );
        const input = {
          engine: Object.freeze([...direct, ...shared].map(info)),
          announced: Object.freeze(announced.reverse()),
          typed: [
            ...announced.slice(0, 2),
            ...packs.map((pack) => `${pack}:private`),
            ...remembered,
          ].map(structureHandle),
          resolve,
        };
        const first = pickerFirstStep(input);
        expect(first.packs).toEqual([...packs].sort());
        expect(first.direct).toEqual([...direct].sort().slice(0, 40).map(info));
        expect(first.typed).toEqual(
          remembered
            .filter((name) => name !== "t:gone")
            .slice(0, 40 - first.direct.length)
            .map(info),
        );
        expect(
          resolve.mock.calls.every(([name]) =>
            remembered.some((id) => id === name),
          ),
        ).toBe(true);
        const all = [...first.direct, ...first.typed];
        expect(all.length).toBeLessThanOrEqual(40);
        for (const pack of first.packs) {
          const rows = packRows(input, pack);
          const expected = packNames(count, pack)
            .map(String)
            .filter((name) => !name.endsWith("7"));
          if (pack === "mystructure") expected.push("mystructure:cabin");
          expected.push(`${pack}:extra`);
          expect(rows).toEqual(expected.slice(0, 100).map(info));
          all.push(...rows);
        }
        expect(new Set(all.map((row) => row.name)).size).toBe(all.length);
      },
    ),
  );
});

it("sorts any catalog before taking 40 and fills remaining places in memory order", async () => {
  await fc.assert(
    fc.property(
      fc.shuffledSubarray(worldNames(120)),
      fc.shuffledSubarray(["z", "a", "b"]),
      (ids, typed) => {
        const resolve = vi.fn((name: string) =>
          name === "gone" ? undefined : info(name),
        );
        const large = (name: string) => ({
          name: structureHandle(name),
          size: { x: 64, y: 384, z: 64 },
        });
        const first = pickerFirstStep({
          engine: Object.freeze(ids.map(large)),
          announced: [],
          typed: [...ids, "gone", ...typed, ...typed].map(structureHandle),
          resolve,
        });
        expect(first.packs).toEqual([]);
        expect([...first.direct, ...first.typed]).toEqual(
          [...[...ids].sort().map(large), ...typed.map(info)].slice(0, 40),
        );
        if (ids.length >= 40) expect(resolve).not.toHaveBeenCalled();
        else
          expect(resolve.mock.calls.some(([name]) => ids.includes(name))).toBe(
            false,
          );
      },
    ),
  );
});

it("skips listed packs and direct rows before spending the last typed lookup", () => {
  const resolve = vi.fn(info);
  const first = pickerFirstStep({
    engine: worldNames(39).map(info),
    announced: [announcedName("house:a")],
    typed: ["house:a", "house:b", "mystructure:0", "house", "later"].map(
      structureHandle,
    ),
    resolve,
  });
  expect(first.packs).toEqual(["house"]);
  expect(first.typed).toEqual([info("house")]);
  expect(resolve.mock.calls).toEqual([["house"]]);
});

it("stops lookups as soon as 100 distinct rows are available, counting engine rows", () => {
  const resolve = vi.fn((name: string) =>
    name === "pack:001" ? undefined : info(name),
  );
  const input = {
    engine: [info("pack:000")],
    announced: packNames(400).reverse(),
    typed: [],
    resolve,
  };
  expect(packRows(input, "pack")).toEqual(
    packNames(101)
      .filter((name) => name !== "pack:001")
      .map(info),
  );
  expect(resolve).toHaveBeenCalledTimes(100);
});

it("orders bare announcements by full ID before cutting off lookups", () => {
  const names = packNames(100, "mystructure");
  const resolve = vi.fn((name: string) =>
    info(name === "cabin" ? "mystructure:cabin" : name),
  );
  expect(
    packRows(
      {
        engine: [],
        announced: [announcedName("cabin"), ...names],
        typed: [],
        resolve,
      },
      "mystructure",
    ),
  ).toEqual(names.map(info));
  expect(resolve).not.toHaveBeenCalledWith("cabin");
});

it("deduplicates bare and full names with or without an engine match", () => {
  const cabin = info("mystructure:cabin");
  for (const engine of [[], [cabin]]) {
    expect(
      packRows(
        {
          engine,
          announced: ["cabin", "mystructure:cabin"].map(announcedName),
          typed: [],
          resolve: () => cabin,
        },
        "mystructure",
      ),
    ).toEqual([cabin]);
  }
});
