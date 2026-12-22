import * as fc from "fast-check";
import { assert, expect, test } from "vitest";
import { LIMITS } from "../../lib/domain/limits";
import {
  duplicateIndexes,
  type PackContents,
  structureIds,
} from "../../lib/domain/packContents";
import { parsePackName } from "../../lib/domain/packName";
import { parseStructureName } from "../../lib/domain/structureName";

test("structure identifiers preserve the order and length of the pack contents", async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.stringMatching(/^[a-z0-9_-]{1,64}$/), {
        maxLength: LIMITS.maxStructures,
        size: "max",
      }),
      (names) => {
        const pack = parsePackName("house_pack");
        assert(pack.ok);
        const contents: PackContents = {
          packName: pack.value,
          structures: names.map((raw) => {
            const name = parseStructureName(raw);
            assert(name.ok);
            return {
              name: name.value,
              size: { x: 1, y: 1, z: 1 },
              bytes: new Uint8Array(),
            };
          }),
        };
        const ids = structureIds(contents);
        expect(ids).toHaveLength(names.length);
        expect(ids.map((id) => id.split(":")[1])).toEqual(names);
        expect(ids.every((id) => id.startsWith("house_pack:"))).toBe(true);
      },
    ),
  );
});

test("returns all occurrences of repeated values in ascending order", () => {
  expect(duplicateIndexes(["a", "b", "a", "c", "b"])).toEqual([0, 1, 2, 4]);
});

test("an index is returned exactly when its value occurs at least twice", async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.oneof(fc.string(), fc.constantFrom("a", "b", "c", ""))),
      (values) => {
        const expected = values.flatMap((value, index) =>
          values.indexOf(value) !== values.lastIndexOf(value) ? [index] : [],
        );
        expect(duplicateIndexes(values)).toEqual(expected);
      },
    ),
  );
});
