import { describe, expect, it } from "vitest";
import { initialState, reduce } from "../../lib/application/packMakerState";
import {
  type PackMakerView,
  type RowView,
  view,
} from "../../lib/application/packMakerView";
import { LIMITS } from "../../lib/domain/limits";
import { encodeNbt } from "../support/nbt";

const bytes = encodeNbt({ format_version: 1, size: { list: [2, 3, 4] } });
const file = { fileName: "a.mcstructure", bytes, byteLength: bytes.length };
const state = reduce(
  { ...initialState, packName: "house_pack" },
  { type: "filesAdded", notAdded: null, files: [file] },
);
const valid: RowView = {
  key: 1,
  fileName: file.fileName,
  byteLength: file.byteLength,
  name: "a",
  id: "house_pack:a",
  size: { x: 2, y: 3, z: 4 },
  oversize: false,
  nameErrors: [],
  fileErrors: [],
};

describe("pack maker view", () => {
  it("shows the identifier and size with validated contents", () => {
    const result: PackMakerView = view(state);
    expect(result.rows).toEqual([valid]);
    expect(result.contents).toEqual({
      packName: state.packName,
      structures: [{ name: "a", size: valid.size, bytes }],
    });
  });

  it("keeps the size with an empty pack name and separates list errors", () => {
    expect(view({ ...state, packName: "" })).toEqual({
      rows: [{ ...valid, id: null }],
      packNameErrors: ["packName.empty"],
      listErrors: [],
      contents: null,
    });
    expect(view(initialState).listErrors).toEqual(["structures.empty"]);
  });

  it("flags a dimension above the engine limit without rejecting the pack", () => {
    const x = LIMITS.engineMaxSize.x + 1;
    const large = encodeNbt({ format_version: 1, size: { list: [x, 3, 4] } });
    const result = view(
      reduce(state, {
        type: "filesAdded",
        notAdded: null,
        files: [{ ...file, fileName: "b.mcstructure", bytes: large }],
      }),
    );
    expect(result.rows[1]).toMatchObject({
      size: { x, y: 3, z: 4 },
      oversize: true,
      nameErrors: [],
      fileErrors: [],
    });
    expect(result.contents).not.toBeNull();
  });

  it("matches errors by current index and keeps identifiers for duplicates", () => {
    const added = reduce(state, {
      type: "filesAdded",
      notAdded: null,
      files: [file, { ...file, fileName: "bad.txt" }, file],
    });
    const removed = reduce(added, { type: "rowRemoved", key: 1 });
    const result = view(
      reduce(removed, { type: "rowRenamed", key: 3, name: "" }),
    );
    const duplicate = { ...valid, nameErrors: ["structure.name.duplicate"] };
    expect(result.rows).toEqual([
      { ...duplicate, key: 2 },
      {
        ...valid,
        key: 3,
        fileName: "bad.txt",
        name: "",
        id: null,
        size: null,
        nameErrors: ["structure.name.empty"],
        fileErrors: ["structure.file.wrongExtension"],
      },
      { ...duplicate, key: 4 },
    ]);
    expect(result.contents).toBeNull();
  });
});
