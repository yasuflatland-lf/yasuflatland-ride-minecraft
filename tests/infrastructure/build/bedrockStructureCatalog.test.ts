import { beforeEach, expect, it, vi } from "vitest";
import { BedrockStructureCatalog } from "../../../src/infrastructure/build/bedrock/bedrockStructureCatalog";

const get = vi.hoisted(() => vi.fn());
vi.mock("@minecraft/server", () => ({ world: { structureManager: { get } } }));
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
