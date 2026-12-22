import { announceScript } from "../domain/announcement";
import { buildManifest, SCRIPT_ENTRY } from "../domain/manifest";
import { type PackContents, structureIds } from "../domain/packContents";
import { packUuids, type Sha1 } from "../domain/packIdentity";
import { type StructureId, structurePath } from "../domain/packLayout";
import { packFileName, packVersionAt } from "../domain/packVersion";

export type ArchiveFile = Readonly<{ path: string; bytes: Uint8Array }>;
export type PackArchive = (
  files: readonly ArchiveFile[],
  modifiedAt: Date,
) => Uint8Array;

export type BuiltPack = Readonly<{
  fileName: string;
  bytes: Uint8Array;
  ids: readonly StructureId[];
}>;

export async function buildPack(
  contents: PackContents,
  deps: { now: Date; sha1: Sha1; archive: PackArchive },
): Promise<BuiltPack> {
  const { packName, structures } = contents;
  const version = packVersionAt(deps.now);
  const uuids = await packUuids(packName, deps.sha1);
  const ids = structureIds(contents);
  const manifest = buildManifest({
    packName,
    version,
    uuids,
    structureCount: structures.length,
  });
  const encoder = new TextEncoder();
  const files: ArchiveFile[] = [
    {
      path: "manifest.json",
      bytes: encoder.encode(`${JSON.stringify(manifest, null, 2)}\n`),
    },
    { path: SCRIPT_ENTRY, bytes: encoder.encode(announceScript(ids)) },
    ...structures.map(({ name, bytes }) => ({
      path: structurePath(packName, name),
      bytes,
    })),
  ];
  return {
    fileName: packFileName(packName, version),
    bytes: deps.archive(files, deps.now),
    ids,
  };
}
