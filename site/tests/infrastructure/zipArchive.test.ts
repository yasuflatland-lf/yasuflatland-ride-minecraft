import { deflateSync, unzipSync } from "fflate";
import { expect, test } from "vitest";
import { zipArchive } from "../../lib/infrastructure/zipArchive";

const files = [
  { path: "z.txt", bytes: new Uint8Array([1, 2, 3]) },
  { path: "a.txt", bytes: new Uint8Array() },
];
const modifiedAt = new Date(2026, 11, 22, 15, 30, 45);

test("keeps archive entry order and round-trips an empty file", () => {
  const entries = unzipSync(zipArchive(files, modifiedAt));
  expect(Object.keys(entries)).toEqual(files.map(({ path }) => path));
  for (const { path, bytes } of files) {
    expect(entries[path]).toEqual(bytes);
  }
});

test("compresses entries at level 6", () => {
  // A seeded three-value byte stream produces distinct output at level 6
  // compared with every other fflate compression level.
  let state = 1;
  const input = Uint8Array.from({ length: 4096 }, () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state >>> 16) % 3;
  });
  const bytes = zipArchive([{ path: "data.bin", bytes: input }], modifiedAt);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(view.getUint32(0, true)).toBe(0x04034b50);
  expect(view.getUint16(8, true)).toBe(8);
  const start = 30 + view.getUint16(26, true) + view.getUint16(28, true);
  const end = start + view.getUint32(18, true);
  expect(bytes.subarray(start, end)).toEqual(deflateSync(input, { level: 6 }));
});

test("stores the supplied modification time in every ZIP entry", () => {
  const bytes = zipArchive(files, modifiedAt);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // ZIP stores local time in DOS fields with two-second precision.
  const dosTime = (15 << 11) | (30 << 5) | 22;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 22;
  const end = bytes.length - 22;
  let central = view.getUint32(end + 16, true);
  for (const _file of files) {
    expect(view.getUint32(central, true)).toBe(0x02014b50);
    expect(view.getUint16(central + 12, true)).toBe(dosTime);
    expect(view.getUint16(central + 14, true)).toBe(dosDate);
    const local = view.getUint32(central + 42, true);
    expect(view.getUint32(local, true)).toBe(0x04034b50);
    expect(view.getUint16(local + 10, true)).toBe(dosTime);
    expect(view.getUint16(local + 12, true)).toBe(dosDate);
    central +=
      46 +
      view.getUint16(central + 28, true) +
      view.getUint16(central + 30, true) +
      view.getUint16(central + 32, true);
  }
  expect(central).toBe(end);
});
