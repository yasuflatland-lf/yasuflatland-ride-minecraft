import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  readStructureSize,
  type StructureFileError,
} from "../../lib/domain/structureFile";
import { encodeNbt, type NbtCompound } from "../support/nbt";

const version = { format_version: 1 };
const dimensions = { size: { list: [19, 10, 15] } };
const header = { ...version, ...dimensions };
const success = { ok: true, value: { x: 19, y: 10, z: 15 } };
const root = [10, 0, 0];
const errors: StructureFileError[] = [
  "notNbt",
  "truncated",
  "wrongFormatVersion",
  "missingSize",
  "invalidSize",
];

function fromHex(hex: string) {
  return Uint8Array.from(hex.split(" "), (part) => Number.parseInt(part, 16));
}

function nest(kind: "compound" | "list", levels: number) {
  let nested: NbtCompound[string] = 1;
  for (let i = 0; i < levels; i++) {
    nested =
      kind === "compound" ? { compound: { nested } } : { list: [nested] };
  }
  return nested;
}

function checkResult(bytes: Uint8Array) {
  const result = readStructureSize(bytes);
  if (result.ok) {
    for (const axis of [result.value.x, result.value.y, result.value.z]) {
      expect(Number.isInteger(axis) && axis > 0).toBe(true);
    }
  } else {
    expect(errors).toContain(result.error);
  }
}

describe("readStructureSize", () => {
  it("skips byte, short, float, double and int array payloads", () => {
    const entries = [
      1, 0, 0, 255, 2, 0, 0, 255, 255, 5, 0, 0, 0, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 11, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0,
    ];
    const body = encodeNbt(header).subarray(root.length);
    expect(
      readStructureSize(Uint8Array.of(...root, ...entries, ...body)),
    ).toEqual(success);
  });

  it("reads either order and skips unrelated entries and nested names", () => {
    const extra = {
      label: "café",
      ids: { longs: [1n, -2n] },
      data: new Uint8Array([1, 2]),
      entities: { list: [] },
      blocks: { list: [{ compound: { size: 0 } }, { compound: { id: 4n } }] },
      nested: { compound: { format_version: 2, size: "ignored" } },
    };
    for (const entries of [
      header,
      { ...dimensions, ...version },
      { ...extra, ...header },
    ]) {
      expect(readStructureSize(encodeNbt(entries))).toEqual(success);
    }
  });

  it("skips a 32768-byte string before the header", () => {
    const bytes = encodeNbt({ label: "a".repeat(32_768), ...header });
    expect(readStructureSize(bytes)).toEqual(success);
  });

  it("stops at the last dimension in an unclosed header", () => {
    const bytes = fromHex(
      "0a 00 00 03 0e 00 66 6f 72 6d 61 74 5f 76 65 72 73 69 6f 6e 01 00 00 00 09 04 00 73 69 7a 65 03 03 00 00 00 13 00 00 00 0a 00 00 00 0f 00 00 00",
    );
    expect(readStructureSize(bytes)).toEqual(success);
    expect(encodeNbt(header)).toEqual(Uint8Array.of(...bytes, 0));
  });

  it("respects both ends of a view and skips a nonempty root name", () => {
    const bytes = Uint8Array.of(
      99,
      10,
      1,
      0,
      65,
      ...encodeNbt(header).subarray(root.length),
    );
    expect(readStructureSize(bytes.subarray(1))).toEqual(success);
    expect(readStructureSize(bytes.subarray(1, -2))).toEqual({
      ok: false,
      error: "truncated",
    });
  });

  it("returns notNbt for an empty file", () => {
    expect(readStructureSize(new Uint8Array())).toEqual({
      ok: false,
      error: "notNbt",
    });
  });

  it("rejects incomplete, gzip and big-endian inputs", () => {
    const bigEndian = fromHex(
      "0a 00 00 03 00 0e 66 6f 72 6d 61 74 5f 76 65 72 73 69 6f 6e 00 00 00 01 09 00 04 73 69 7a 65 03 00 00 00 03 00 00 00 13 00 00 00 0a 00 00 00 0f 00",
    );
    for (const input of [fromHex("0a"), fromHex("1f 8b"), bigEndian]) {
      expect(readStructureSize(input)).toMatchObject({
        ok: false,
        error: expect.stringMatching(/^(notNbt|truncated)$/),
      });
    }
  });

  const invalid: [NbtCompound, StructureFileError][] = [
    [{}, "wrongFormatVersion"],
    [
      { nested: { compound: version }, size: { list: [1, 2, 3] } },
      "wrongFormatVersion",
    ],
    [{ ...header, format_version: 2 }, "wrongFormatVersion"],
    [{ format_version: 1n, size: 0 }, "wrongFormatVersion"],
    [version, "missingSize"],
    [{ ...version, size: 1 }, "invalidSize"],
    ...[
      [1, 2],
      [1, 0, 3],
      [-1, 2, 3],
      // Both halves are positive if the reader mistakes longs for ints.
      [0x100000001n, 0x100000001n, 0x100000001n],
    ].map((list): [NbtCompound, StructureFileError] => [
      { ...version, size: { list } },
      "invalidSize",
    ]),
  ];
  it.each(invalid)("validates %o as %s", (entries, error) => {
    expect(readStructureSize(encodeNbt(entries))).toEqual({ ok: false, error });
  });

  it("prioritizes walk failures over field errors", () => {
    const wrong = encodeNbt({ format_version: 2 }).subarray(0, -1);
    expect(readStructureSize(wrong)).toEqual({ ok: false, error: "truncated" });
    const bad = encodeNbt({ size: 0 }).subarray(0, -1);
    expect(readStructureSize(Uint8Array.of(...bad, 13))).toEqual({
      ok: false,
      error: "notNbt",
    });
  });

  it.each([
    ["compound", 64, success],
    ["compound", 65, { ok: false, error: "notNbt" }],
    ["list", 64, success],
    ["list", 65, { ok: false, error: "notNbt" }],
  ] as const)("checks %s nesting at %i levels", (kind, levels, expected) => {
    const bytes = encodeNbt({ nested: nest(kind, levels), ...header });
    expect(readStructureSize(bytes)).toEqual(expected);
  });

  it("rejects unknown tags, nonempty end lists and negative counts", () => {
    for (const entry of [
      [13],
      [9, 0, 0, 13, 0, 0, 0, 0],
      [9, 0, 0, 0, 1, 0, 0, 0],
      [7, 0, 0, 255, 255, 255, 255],
      [9, 0, 0, 3, 255, 255, 255, 255],
      [9, 0, 0, 10, 255, 255, 255, 255],
    ]) {
      expect(readStructureSize(Uint8Array.of(...root, ...entry))).toEqual({
        ok: false,
        error: "notNbt",
      });
    }
  });

  it("bounds two billion bytes or elements by the 30 available bytes", () => {
    const count = [0, 0x94, 0x35, 0x77];
    for (const prefix of [
      [7, 0, 0],
      [9, 0, 0, 4],
      [9, 0, 0, 10],
    ]) {
      const bytes = new Uint8Array(30);
      bytes.set([...root, ...prefix, ...count]);
      expect(readStructureSize(bytes)).toEqual({
        ok: false,
        error: "truncated",
      });
    }
  });

  it("returns a Result for arbitrary inputs and compound bodies", async () => {
    await fc.assert(
      fc.property(fc.uint8Array(), (bytes) => {
        checkResult(bytes);
        checkResult(Uint8Array.of(...root, ...bytes));
      }),
    );
  });

  const axis = fc.integer({ min: 1, max: 100_000 });
  it("round trips positive dimensions including oversized structures", async () => {
    await fc.assert(
      fc.property(axis, axis, axis, (x, y, z) => {
        expect(
          readStructureSize(
            encodeNbt({ ...version, size: { list: [x, y, z] } }),
          ),
        ).toEqual({ ok: true, value: { x, y, z } });
      }),
    );
  });

  it("returns a Result for every proper prefix", async () => {
    await fc.assert(
      fc.property(fc.string(), fc.uint8Array(), (label, data) => {
        const bytes = encodeNbt({ label, data, ...header });
        for (let end = 0; end < bytes.length; end++)
          checkResult(bytes.subarray(0, end));
      }),
    );
  });
});
