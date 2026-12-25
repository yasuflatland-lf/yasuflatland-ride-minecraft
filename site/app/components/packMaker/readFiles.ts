import type { RawStructure } from "../../../lib/application/packInput";

async function readBytes(file: File) {
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch {
    return new Uint8Array();
  }
}

export async function readFiles(files: File[], read: readonly boolean[]) {
  const result: Omit<RawStructure, "name">[] = [];
  for (const [index, file] of files.entries()) {
    if (index >= read.length) break;
    result.push({
      fileName: file.name,
      byteLength: file.size,
      bytes: read[index] ? await readBytes(file) : new Uint8Array(),
    });
  }
  return result;
}
