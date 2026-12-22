import { readFileSync } from "node:fs";
import { assert, expect, test } from "vitest";
import {
  buildManifest,
  ENGINE,
  type Manifest,
  SCRIPT_ENTRY,
} from "../../lib/domain/manifest";
import type { PackUuids } from "../../lib/domain/packIdentity";
import { parsePackName } from "../../lib/domain/packName";
import type { PackVersion } from "../../lib/domain/packVersion";

const pack = parsePackName("house_pack");
assert(pack.ok);
const version: PackVersion = [2026, 1222, 27922];
const uuids: PackUuids = {
  header: "7c97c0f9-f2df-5985-a828-43ffe63ab152",
  data: "982ffa54-fe1f-56fe-b7bb-bd8ebd283a2f",
  script: "57ee7204-f194-5ab2-9f74-a98c3a9cb561",
};

test("the manifest declares the pack, both modules and the server dependency", () => {
  const manifest: Manifest = buildManifest({
    packName: pack.value,
    version,
    uuids,
    structureCount: 3,
  });
  expect(SCRIPT_ENTRY).toBe("scripts/announce.js");
  expect(manifest).toEqual({
    format_version: 2,
    header: {
      name: "house_pack",
      description:
        "3 structures for the Structure Placer. Made with Structure Pack Maker.",
      uuid: "7c97c0f9-f2df-5985-a828-43ffe63ab152",
      version: [2026, 1222, 27922],
      min_engine_version: [1, 21, 100],
    },
    modules: [
      {
        type: "data",
        uuid: "982ffa54-fe1f-56fe-b7bb-bd8ebd283a2f",
        version: [2026, 1222, 27922],
      },
      {
        type: "script",
        language: "javascript",
        uuid: "57ee7204-f194-5ab2-9f74-a98c3a9cb561",
        version: [2026, 1222, 27922],
        entry: "scripts/announce.js",
      },
    ],
    dependencies: [{ module_name: "@minecraft/server", version: "2.2.0" }],
  });
});

test("a pack containing one structure has a singular description", () => {
  const manifest = buildManifest({
    packName: pack.value,
    version,
    uuids,
    structureCount: 1,
  });
  expect(manifest.header.description).toBe(
    "1 structure for the Structure Placer. Made with Structure Pack Maker.",
  );
});

test("engine and server module versions match the add-on manifest", () => {
  const addon = JSON.parse(
    readFileSync(
      new URL("../../../packs/yasu_ride_bp/manifest.json", import.meta.url),
      "utf8",
    ),
  );
  expect(ENGINE.minEngineVersion).toEqual(addon.header.min_engine_version);
  expect(ENGINE.serverModuleVersion).toEqual(
    addon.dependencies.find(
      (dependency: { module_name?: string }) =>
        dependency.module_name === "@minecraft/server",
    )?.version,
  );
});
