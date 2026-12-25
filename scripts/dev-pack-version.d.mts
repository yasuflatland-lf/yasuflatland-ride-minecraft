type Version = readonly number[];
type Worktree = { path: string; counter: number };

interface Manifest {
  header: { uuid: string; version: Version; [key: string]: unknown };
  modules: { version: Version; [key: string]: unknown }[];
  dependencies: { uuid?: string; version: Version | string }[];
  [key: string]: unknown;
}

export const DEV_PATCH_BASE: number;
export const DEV_PATCH_MAX: number;
export const DEV_EPOCH_MS: number;
export const RESOURCE_PACK_UUID: string;

export function timeFloor(nowMs: number): number;
export function readCounter(stateText: string | undefined): number;
export function servedBeforeWarnings(options: {
  previous: number;
  counter: number;
  others: readonly Worktree[];
}): string[];

export function devPackVersion(
  committedVersion: Version,
  counter: number,
): number[];

export function rewriteResourcePack<T extends Manifest>(
  manifest: T,
  version: Version,
): T;

export function rewriteBehaviorPack<T extends Manifest>(
  manifest: T,
  version: Version,
): T;

export function rewriteTestBehaviorPack<T extends Manifest>(
  manifest: T,
  behaviorPack: Manifest,
): T;

export function writeDevManifests(options: {
  packsDir: string;
  dataDir: string;
  now?: number;
  others?: readonly Worktree[];
}): {
  version: number[];
  resourcePack: Manifest;
  behaviorPack: Manifest;
  testBehaviorPack: Manifest;
  warnings: string[];
};
