type Value =
  | number
  | bigint
  | string
  | Uint8Array
  | { longs: bigint[] }
  | { list: Value[] }
  | { compound: NbtCompound };
export type NbtCompound = { [name: string]: Value };

const TAG = {
  end: 0,
  int: 3,
  long: 4,
  byteArray: 7,
  string: 8,
  list: 9,
  compound: 10,
  longArray: 12,
};

function tag(value: Value): number {
  if (typeof value === "number") return TAG.int;
  if (typeof value === "bigint") return TAG.long;
  if (typeof value === "string") return TAG.string;
  if (value instanceof Uint8Array) return TAG.byteArray;
  if ("longs" in value) return TAG.longArray;
  return "list" in value ? TAG.list : TAG.compound;
}

export function encodeNbt(root: NbtCompound): Uint8Array {
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  const buffer = new Uint8Array(BigInt64Array.BYTES_PER_ELEMENT);
  const view = new DataView(buffer.buffer);

  function int(value: number) {
    view.setInt32(0, value, true);
    bytes.push(...buffer.subarray(0, Int32Array.BYTES_PER_ELEMENT));
  }

  function string(value: string) {
    const encoded = encoder.encode(value);
    view.setUint16(0, encoded.length, true);
    bytes.push(
      ...buffer.subarray(0, Uint16Array.BYTES_PER_ELEMENT),
      ...encoded,
    );
  }

  function payload(value: Value): void {
    if (typeof value === "number") int(value);
    else if (typeof value === "bigint") {
      view.setBigInt64(0, value, true);
      bytes.push(...buffer);
    } else if (typeof value === "string") string(value);
    else if (value instanceof Uint8Array) {
      int(value.length);
      for (const byte of value) bytes.push(byte);
    } else if ("longs" in value) {
      int(value.longs.length);
      value.longs.forEach(payload);
    } else if ("list" in value) {
      const first = value.list[0];
      bytes.push(first === undefined ? TAG.end : tag(first));
      int(value.list.length);
      value.list.forEach(payload);
    } else {
      for (const [name, entry] of Object.entries(value.compound)) {
        bytes.push(tag(entry));
        string(name);
        payload(entry);
      }
      bytes.push(TAG.end);
    }
  }

  bytes.push(TAG.compound);
  string("");
  payload({ compound: root });
  return Uint8Array.from(bytes);
}
