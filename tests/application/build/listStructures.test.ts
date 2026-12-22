import { expect, it, vi } from "vitest";
import { ListStructures } from "../../../src/application/build/listStructures";
import { structureHandle } from "../../../src/domain/build/structure/handle";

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
    new ListStructures(catalog, memory, { names: () => [] }).execute(),
  ).toEqual([engine, remembered]);
  expect(catalog.list).toHaveBeenCalledOnce();
  expect(memory.typedNames).toHaveBeenCalledOnce();
  expect(catalog.find.mock.calls).toEqual([["house:gone"], [remembered.name]]);
});

it("passes announced names to the picker for resolution", () => {
  const entry = {
    name: structureHandle("pack:cabin"),
    size: { x: 4, y: 5, z: 6 },
  };
  const announced = { names: () => ["cabin"] };
  const catalog = {
    list: () => [],
    find: (name: string) => (name === "cabin" ? entry : undefined),
  };
  expect(
    new ListStructures(catalog, { typedNames: () => [] }, announced).execute(),
  ).toEqual([entry]);
});
