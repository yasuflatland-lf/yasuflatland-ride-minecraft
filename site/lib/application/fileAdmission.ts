import { LIMITS } from "../domain/limits";

export type FileMeta = Readonly<{ fileName: string; byteLength: number }>;
export type NotAdded = Readonly<{
  count: number;
  reason: "tooMany" | "totalTooLarge";
}>;

export function admitFiles(
  rows: readonly FileMeta[],
  incoming: readonly FileMeta[],
): Readonly<{ read: readonly boolean[]; notAdded: NotAdded | null }> {
  const read: boolean[] = [];
  let total = rows.reduce((sum, row) => sum + row.byteLength, 0);
  for (const { fileName, byteLength } of incoming) {
    const full = rows.length + read.length >= LIMITS.maxStructures;
    if (full || total + byteLength > LIMITS.maxTotalBytes) {
      return {
        read,
        notAdded: {
          count: incoming.length - read.length,
          reason: full ? "tooMany" : "totalTooLarge",
        },
      };
    }
    total += byteLength;
    read.push(
      fileName.toLowerCase().endsWith(".mcstructure") &&
        byteLength <= LIMITS.maxFileBytes,
    );
  }
  return { read, notAdded: null };
}
