import type { PackName } from "./packName";

export type Sha1 = (bytes: Uint8Array) => Promise<Uint8Array>;

// Changing the namespace would give regenerated packs new identities.
export const PACK_UUID_NAMESPACE = "1f20d78d-3835-473e-8b42-32be172ea9fd";

export type PackUuids = Readonly<{
  header: string;
  data: string;
  script: string;
}>;

export async function uuidV5(
  namespace: string,
  name: string,
  sha1: Sha1,
): Promise<string> {
  const hex = namespace.replaceAll("-", "");
  const nameBytes = new TextEncoder().encode(name);
  const bytes = new Uint8Array(16 + nameBytes.length);
  for (let i = 0; i < 16; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  bytes.set(nameBytes, 16);

  const uuid = new Uint8Array((await sha1(bytes)).subarray(0, 16));
  const view = new DataView(uuid.buffer, uuid.byteOffset, uuid.byteLength);
  view.setUint8(6, (view.getUint8(6) & 0x0f) | 0x50);
  view.setUint8(8, (view.getUint8(8) & 0x3f) | 0x80);

  const value = Array.from(uuid, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return [
    value.slice(0, 8),
    value.slice(8, 12),
    value.slice(12, 16),
    value.slice(16, 20),
    value.slice(20),
  ].join("-");
}

export async function packUuids(
  pack: PackName,
  sha1: Sha1,
): Promise<PackUuids> {
  const [header, data, script] = await Promise.all([
    uuidV5(PACK_UUID_NAMESPACE, `${pack}/header`, sha1),
    uuidV5(PACK_UUID_NAMESPACE, `${pack}/data`, sha1),
    uuidV5(PACK_UUID_NAMESPACE, `${pack}/script`, sha1),
  ]);
  return { header, data, script };
}
