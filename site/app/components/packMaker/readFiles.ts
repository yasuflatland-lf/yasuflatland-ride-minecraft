import type { RawStructure } from "../../../lib/application/packInput";
import { LIMITS } from "../../../lib/domain/limits";

async function readBytes(file: File) {
  if (file.size > LIMITS.maxFileBytes) return new Uint8Array();
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch {
    return new Uint8Array();
  }
}

export async function readFiles(files: File[]) {
  const result: Omit<RawStructure, "name">[] = [];
  for (const file of files) {
    result.push({
      fileName: file.name,
      byteLength: file.size,
      bytes: await readBytes(file),
    });
  }
  return result;
}
