import { err, ok, type Result } from "./result";
import type { StructureSize } from "./structureSize";

export type StructureFileError =
  "notNbt" | "truncated" | "wrongFormatVersion" | "missingSize" | "invalidSize";

const TAG = {
  end: 0,
  byte: 1,
  short: 2,
  int: 3,
  long: 4,
  float: 5,
  double: 6,
  byteArray: 7,
  string: 8,
  list: 9,
  compound: 10,
  intArray: 11,
  longArray: 12,
} as const;
const WIDTH: Partial<Record<number, number>> = {
  [TAG.byte]: 1,
  [TAG.short]: 2,
  [TAG.int]: 4,
  [TAG.long]: 8,
  [TAG.float]: 4,
  [TAG.double]: 8,
};
const MAX_DEPTH = 64;
const FORMAT_VERSION = 1;
const AXES = 3;
const encoder = new TextEncoder();
const VERSION_NAME = encoder.encode("format_version");
const SIZE_NAME = encoder.encode("size");

export function readStructureSize(
  bytes: Uint8Array,
): Result<StructureSize, StructureFileError> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  let failure: "notNbt" | "truncated" | undefined;
  let validVersion: boolean | undefined;
  let size: StructureSize | null | undefined;

  // Once a read fails, leave the cursor in place and unwind the walk.
  function advance(length: number): boolean {
    if (failure) return false;
    if (length < 0) failure = "notNbt";
    else if (offset + length > view.byteLength) failure = "truncated";
    else {
      offset += length;
      return true;
    }
    return false;
  }

  function byte(): number {
    return advance(1) ? view.getUint8(offset - 1) : 0;
  }

  function int(): number {
    const width = Int32Array.BYTES_PER_ELEMENT;
    return advance(width) ? view.getInt32(offset - width, true) : 0;
  }

  function skipString(): number {
    const width = Uint16Array.BYTES_PER_ELEMENT;
    if (!advance(width)) return 0;
    const length = view.getUint16(offset - width, true);
    return advance(length) ? length : 0;
  }

  function matches(name: Uint8Array, length: number): boolean {
    return (
      length === name.length &&
      name.every((value, i) => bytes[offset - length + i] === value)
    );
  }

  function list(depth: number, readSize: boolean): void {
    const element = byte();
    if (element > TAG.longArray) {
      failure = "notNbt";
      return;
    }
    const count = int();
    if (failure) return;
    if (count < 0 || (element === TAG.end && count !== 0)) {
      failure = "notNbt";
      return;
    }
    if (readSize && element === TAG.int && count === AXES) {
      const x = int(),
        y = int(),
        z = int();
      if (x > 0 && y > 0 && z > 0) size = { x, y, z };
      return;
    }
    const width = WIDTH[element];
    if (width) {
      advance(count * width);
      return;
    }
    for (let i = 0; i < count && !failure; i++) payload(element, depth);
  }

  function payload(tag: number, depth: number, readSize = false): void {
    const width = WIDTH[tag];
    if (width) {
      advance(width);
      return;
    }
    if (depth >= MAX_DEPTH && (tag === TAG.compound || tag === TAG.list)) {
      failure = "notNbt";
      return;
    }
    switch (tag) {
      case TAG.byteArray:
        advance(int());
        break;
      case TAG.intArray:
        advance(int() * Int32Array.BYTES_PER_ELEMENT);
        break;
      case TAG.longArray:
        advance(int() * BigInt64Array.BYTES_PER_ELEMENT);
        break;
      case TAG.string:
        skipString();
        break;
      case TAG.list:
        list(depth + 1, readSize);
        break;
      case TAG.compound:
        compound(depth + 1);
        break;
    }
  }

  function compound(depth: number): void {
    while (!failure) {
      const tag = byte();
      if (tag === TAG.end) return;
      if (tag > TAG.longArray) {
        failure = "notNbt";
        return;
      }
      const length = skipString();
      if (failure) return;
      if (depth === 0 && matches(VERSION_NAME, length)) {
        validVersion = tag === TAG.int && int() === FORMAT_VERSION;
        if (tag !== TAG.int) payload(tag, depth);
      } else if (depth === 0 && matches(SIZE_NAME, length)) {
        size = null;
        payload(tag, depth, true);
      } else {
        payload(tag, depth);
      }
      if (depth === 0 && validVersion !== undefined && size !== undefined)
        return;
    }
  }

  if (byte() !== TAG.compound) return err("notNbt");
  skipString();
  compound(0);
  if (failure) return err(failure);
  if (!validVersion) return err("wrongFormatVersion");
  if (size === undefined) return err("missingSize");
  return size === null ? err("invalidSize") : ok(size);
}
