import { world } from "@minecraft/server";
import { beforeEach, expect, it, vi } from "vitest";
import { BedrockStructureCatalog } from "../../../src/infrastructure/build/bedrock/bedrockStructureCatalog";

const packIds = vi.hoisted(() => vi.fn(() => ["house:c", "yasu_ride:x"]));
const get = vi.hoisted(() => vi.fn());
vi.mock("@minecraft/server", () => ({
  world: {
    structureManager: {
      get,
      getWorldStructureIds: () => [
        "mystructure:b",
        "yasu_build:clip_1",
        "mystructure:a",
      ],
      getPackStructureIds: packIds,
    },
  },
}));
const catalog = new BedrockStructureCatalog();
beforeEach(() => {
  get.mockReset();
});
it("uses the trimmed lookup and returns the full engine id", () => {
  const size = { x: 3, y: 1, z: 2 };
  get.mockReturnValue({ id: "mystructure:a", size });
  expect(catalog.find("  a ")).toEqual({ name: "mystructure:a", size });
  expect(get).toHaveBeenCalledWith("a");
});
it("looks up a 128-character name", () => {
  const name = "a".repeat(128);
  catalog.find(name);
  expect(get).toHaveBeenCalledWith(name);
});

it.each(["", "   ", "a".repeat(129), "yasu_build:x", " yasu_ride:x "])(
  "rejects %s locally",
  (name) => {
    expect(catalog.find(name)).toBeUndefined();
    expect(get).not.toHaveBeenCalled();
  },
);
it("treats lookup errors as missing", () => {
  get.mockImplementation(() => {
    throw new Error("invalid");
  });
  expect(catalog.find("a")).toBeUndefined();
});

it("combines world and pack structures in name order without private namespaces", () => {
  const size = { x: 64, y: 384, z: 64 };
  get.mockImplementation((id) => ({ id, size }));
  expect(catalog.list()).toEqual(
    ["house:c", "mystructure:a", "mystructure:b"].map((name) => ({
      name,
      size,
    })),
  );
});

it("filters and sorts world structures without a pack enumeration method", () => {
  const size = { x: 2, y: 1, z: 3 };
  get.mockImplementation((id) => ({ id, size }));
  Reflect.deleteProperty(world.structureManager, "getPackStructureIds");
  try {
    expect(catalog.list()).toEqual([
      { name: "mystructure:a", size },
      { name: "mystructure:b", size },
    ]);
  } finally {
    Object.assign(world.structureManager, { getPackStructureIds: packIds });
  }
});

it("skips a structure whose size is unreadable", () => {
  get.mockImplementation((id) => ({
    id,
    get size() {
      if (id === "mystructure:a") throw new Error("gone");
      return { x: 2, y: 1, z: 3 };
    },
  }));
  expect(catalog.list().map((entry) => entry.name)).toEqual([
    "house:c",
    "mystructure:b",
  ]);
});

it("deduplicates ids and keeps world entries when pack enumeration fails", () => {
  get.mockImplementation((id) => ({ id, size: { x: 1, y: 1, z: 1 } }));
  packIds.mockReturnValueOnce(["mystructure:b"]).mockImplementationOnce(() => {
    throw new Error("unavailable");
  });
  for (const entries of [catalog.list(), catalog.list()])
    expect(entries.map((entry) => entry.name)).toEqual([
      "mystructure:a",
      "mystructure:b",
    ]);
});
