import { expect, it, vi } from "vitest";
import { ListStructures } from "../../../src/application/build/listStructures";
import { parseStructureName } from "../../../src/domain/build/placer/structureName";
import { structureHandle } from "../../../src/domain/build/structure/handle";

function announcedNames(...raw: string[]) {
  return raw.map(parseStructureName).filter((name) => name !== undefined);
}

it("lists catalog entries and resolves remembered names through the ports", () => {
  const engine = {
    name: structureHandle("house:listed"),
    size: { x: 1, y: 2, z: 3 },
  };
  const remembered = {
    name: structureHandle("house:remembered"),
    size: { x: 4, y: 5, z: 6 },
  };
  const catalog = {
    list: vi.fn(() => [engine]),
    find: vi.fn((name: string) =>
      name === remembered.name ? remembered : undefined,
    ),
  };
  const memory = {
    typedNames: vi.fn(() => [structureHandle("house:gone"), remembered.name]),
  };
  expect(
    new ListStructures(catalog, memory, {
      names: () => [],
      droppedAny: () => false,
    }).firstStep(),
  ).toEqual({
    packs: [],
    direct: [engine],
    typed: [remembered],
    dropped: false,
  });
  expect(catalog.list).toHaveBeenCalledOnce();
  expect(memory.typedNames).toHaveBeenCalledOnce();
  expect(catalog.find.mock.calls).toEqual([["house:gone"], [remembered.name]]);
});

it("passes announced names to the picker for resolution", () => {
  const entry = {
    name: structureHandle("mystructure:cabin"),
    size: { x: 4, y: 5, z: 6 },
  };
  const announced = {
    names: () => announcedNames("cabin"),
    droppedAny: () => false,
  };
  const catalog = {
    list: () => [],
    find: (name: string) => (name === "cabin" ? entry : undefined),
  };
  expect(
    new ListStructures(catalog, { typedNames: () => [] }, announced).rowsOf(
      "mystructure",
    ),
  ).toEqual([entry]);
});

it("caches announced hits and misses but looks up typed names on every opening", () => {
  const cabin = structureHandle("pack:cabin");
  const house = structureHandle("house:remembered");
  const entries = [cabin, house].map((name) => ({
    name,
    size: { x: 1, y: 2, z: 3 },
  }));
  const catalog = {
    list: () => [],
    find: vi.fn((name: string) => entries.find((entry) => entry.name === name)),
  };
  const announced = {
    names: vi.fn(() => announcedNames("pack:gone", cabin)),
    droppedAny: () => true,
  };
  const memory = { typedNames: () => [house, structureHandle("house:gone")] };
  const picker = new ListStructures(catalog, memory, announced);

  for (let i = 0; i < 2; i++) {
    expect(picker.firstStep()).toEqual({
      dropped: true,
      packs: ["pack"],
      direct: [],
      typed: [entries[1]],
    });
    expect(picker.rowsOf("pack")).toEqual([entries[0]]);
  }
  expect(catalog.find.mock.calls).toEqual([
    [house],
    ["house:gone"],
    [cabin],
    ["pack:gone"],
    [house],
    ["house:gone"],
  ]);
});
