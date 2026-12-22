import type { PackName } from "./packName";

export type PackVersion = readonly [number, number, number];

export function packVersionAt(date: Date): PackVersion {
  const seconds =
    date.getUTCHours() * 3600 +
    date.getUTCMinutes() * 60 +
    date.getUTCSeconds();
  // BDS ignores packs with a patch component above 65535 (ADR 0274).
  return [
    date.getUTCFullYear(),
    (date.getUTCMonth() + 1) * 100 + date.getUTCDate(),
    Math.floor(seconds / 2),
  ];
}

export function formatPackVersion(version: PackVersion): string {
  return version.join(".");
}

export function packFileName(pack: PackName, version: PackVersion): string {
  return `${pack}-${formatPackVersion(version)}.mcpack`;
}
