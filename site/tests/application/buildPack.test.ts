import { createHash } from "node:crypto";
import * as fc from "fast-check";
import { unzipSync } from "fflate";
import { assert, expect, test, vi } from "vitest";
import { buildPack } from "../../lib/application/buildPack";
import { announceScript } from "../../lib/domain/announcement";
import { buildManifest } from "../../lib/domain/manifest";
import type {
  PackContents,
  PackStructure,
} from "../../lib/domain/packContents";
import { packUuids, type Sha1 } from "../../lib/domain/packIdentity";
import { structurePath } from "../../lib/domain/packLayout";
import { parsePackName } from "../../lib/domain/packName";
import { parseStructureName } from "../../lib/domain/structureName";
import { zipArchive } from "../../lib/infrastructure/zipArchive";

const sha1: Sha1 = async (bytes) =>
  new Uint8Array(createHash("sha1").update(bytes).digest());
const deps = {
  now: new Date("2026-12-22T15:30:45Z"),
  sha1,
  archive: zipArchive,
};
const pack = parsePackName("house_pack");
assert(pack.ok);

function structure(raw: string, bytes: Uint8Array): PackStructure {
  const name = parseStructureName(raw);
  assert(name.ok);
  return { name: name.value, size: { x: 1, y: 1, z: 1 }, bytes };
}

const contents: PackContents = {
  packName: pack.value,
  structures: [
    structure("roof", new Uint8Array([0, 255, 42])),
    structure("house", new Uint8Array([1, 2, 3])),
  ],
};

test("builds a named pack with the manifest, script and structures in order", async () => {
  const built = await buildPack(contents, deps);
  expect(built.fileName).toBe("house_pack-2026.1222.27922.mcpack");
  expect(built.ids).toEqual(["house_pack:roof", "house_pack:house"]);

  const entries = unzipSync(built.bytes);
  expect(Object.keys(entries)).toEqual([
    "manifest.json",
    "scripts/announce.js",
    "structures/house_pack/roof.mcstructure",
    "structures/house_pack/house.mcstructure",
  ]);
  const decoder = new TextDecoder();
  const manifest = buildManifest({
    packName: pack.value,
    version: [2026, 1222, 27922],
    uuids: await packUuids(pack.value, sha1),
    structureCount: 2,
  });
  const manifestText = decoder.decode(entries["manifest.json"]);
  expect(JSON.parse(manifestText)).toEqual(manifest);
  expect(manifestText).toBe(`${JSON.stringify(manifest, null, 2)}\n`);
  expect(decoder.decode(entries["scripts/announce.js"])).toBe(
    announceScript(built.ids),
  );
  for (const { name, bytes } of contents.structures) {
    expect(entries[structurePath(pack.value, name)]).toEqual(bytes);
  }
});

test("builds byte-identical packs for the same contents and time", async () => {
  const first = await buildPack(contents, deps);
  const second = await buildPack(contents, deps);
  expect(second.bytes).toEqual(first.bytes);
});

test("passes the supplied build time to the archive", async () => {
  const archive = vi.fn(zipArchive);
  await buildPack(contents, { ...deps, archive });
  expect(archive).toHaveBeenCalledWith(expect.any(Array), deps.now);
});

test("every structure's bytes survive the archive unchanged", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uniqueArray(
        fc.record({
          name: fc.stringMatching(/^[a-z0-9_-]{1,64}$/),
          bytes: fc.uint8Array({ minLength: 0 }),
        }),
        { minLength: 1, maxLength: 5, selector: ({ name }) => name },
      ),
      async (files) => {
        const structures = files.map(({ name, bytes }) =>
          structure(name, bytes),
        );
        const built = await buildPack(
          { packName: pack.value, structures },
          deps,
        );
        const entries = unzipSync(built.bytes);
        expect(Object.keys(entries)).toHaveLength(2 + structures.length);
        for (const { name, bytes } of structures) {
          expect(entries[structurePath(pack.value, name)]).toEqual(bytes);
        }
      },
    ),
    { examples: [[[{ name: "empty", bytes: new Uint8Array() }]]] },
  );
});
