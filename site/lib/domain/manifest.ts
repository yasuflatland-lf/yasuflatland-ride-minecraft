import type { PackUuids } from "./packIdentity";
import type { PackName } from "./packName";
import type { PackVersion } from "./packVersion";

export const ENGINE = {
  minEngineVersion: [1, 21, 100],
  serverModuleVersion: "2.2.0",
} as const;

export const SCRIPT_ENTRY = "scripts/announce.js";

export type Manifest = Readonly<{
  format_version: 2;
  header: Readonly<{
    name: PackName;
    description: string;
    uuid: string;
    version: PackVersion;
    min_engine_version: PackVersion;
  }>;
  modules: readonly [
    Readonly<{
      type: "data";
      uuid: string;
      version: PackVersion;
    }>,
    Readonly<{
      type: "script";
      language: "javascript";
      uuid: string;
      version: PackVersion;
      entry: "scripts/announce.js";
    }>,
  ];
  dependencies: readonly [
    Readonly<{
      module_name: "@minecraft/server";
      version: string;
    }>,
  ];
}>;

export function buildManifest(input: {
  packName: PackName;
  version: PackVersion;
  uuids: PackUuids;
  structureCount: number;
}): Manifest {
  const { packName, version, uuids, structureCount } = input;
  const structures = structureCount === 1 ? "structure" : "structures";
  return {
    format_version: 2,
    header: {
      name: packName,
      description: `${structureCount} ${structures} for the Structure Placer. Made with Structure Pack Maker.`,
      uuid: uuids.header,
      version,
      min_engine_version: ENGINE.minEngineVersion,
    },
    modules: [
      { type: "data", uuid: uuids.data, version },
      {
        type: "script",
        language: "javascript",
        uuid: uuids.script,
        version,
        entry: SCRIPT_ENTRY,
      },
    ],
    dependencies: [
      { module_name: "@minecraft/server", version: ENGINE.serverModuleVersion },
    ],
  };
}
