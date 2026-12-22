import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Action,
  initialState,
  type PackMakerState,
  type Row,
  reduce,
  toRawInput,
} from "../../lib/application/packMakerState";
import { LIMITS } from "../../lib/domain/limits";

function file(fileName: string) {
  return { fileName, bytes: new Uint8Array(), byteLength: 0 };
}
const home = file("Sunny Home.mcstructure");
const b = file("b.mcstructure");
const first: Row = { ...home, key: 1, name: "sunny_home" };
const second: Row = { ...b, key: 2, name: "b" };
const state: PackMakerState = {
  packName: "",
  rows: [first, second],
  nextKey: 3,
};

describe("pack maker state", () => {
  it("appends files in order with suggested names and strips keys from the input", () => {
    expect(initialState).toEqual({ packName: "", rows: [], nextKey: 1 });
    const added = reduce(initialState, { type: "filesAdded", files: [home] });
    expect(reduce(added, { type: "filesAdded", files: [b] })).toEqual(state);
    expect(toRawInput(state)).toEqual({
      packName: "",
      structures: [
        { ...home, name: first.name },
        { ...b, name: "b" },
      ],
    });
  });

  it("keeps all files for validation", () => {
    const files = Array.from({ length: LIMITS.maxStructures + 1 }, () =>
      file("bad.txt"),
    );
    expect(
      reduce(initialState, { type: "filesAdded", files }).rows,
    ).toHaveLength(files.length);
  });

  it("changes only the selected field or row", () => {
    expect(reduce(state, { type: "rowRenamed", key: 2, name: "shed" })).toEqual(
      { ...state, rows: [first, { ...second, name: "shed" }] },
    );
    expect(reduce(state, { type: "rowRemoved", key: 1 })).toEqual({
      ...state,
      rows: [second],
    });
    expect(
      reduce(state, { type: "packNameChanged", packName: "houses" }),
    ).toEqual({ ...state, packName: "houses" });
    expect(reduce(state, { type: "rowRemoved", key: 9 })).toEqual(state);
    expect(reduce(state, { type: "rowRenamed", key: 9, name: "shed" })).toEqual(
      state,
    );
  });

  it("keeps keys unique and below nextKey after any sequence of edits", async () => {
    const key = fc.integer({ min: 1, max: 10 });
    const action: fc.Arbitrary<Action> = fc.oneof(
      fc.record({
        type: fc.constant("filesAdded"),
        files: fc.array(fc.string().map(file), { maxLength: 4 }),
      }),
      fc.record({ type: fc.constant("rowRenamed"), key, name: fc.string() }),
      fc.record({ type: fc.constant("rowRemoved"), key }),
      fc.record({
        type: fc.constant("packNameChanged"),
        packName: fc.string(),
      }),
    );
    await fc.assert(
      fc.property(fc.array(action), (actions) => {
        const { rows, nextKey } = actions.reduce(reduce, initialState);
        const keys = rows.map((row) => row.key);
        expect(new Set(keys).size).toBe(keys.length);
        expect(keys.every((key) => key < nextKey)).toBe(true);
      }),
    );
  });
});
