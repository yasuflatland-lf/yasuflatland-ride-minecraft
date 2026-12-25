type Version = readonly number[];

interface Manifest {
  header: { uuid: string; version: Version; [key: string]: unknown };
  modules: { version: Version; [key: string]: unknown }[];
  dependencies: { uuid?: string; version: Version | string }[];
  [key: string]: unknown;
}

export const repoRoot: string;
export const DEV_CONTAINER: "yasuflatland-ride-bds";
export const COMPOSE_FILE: string;
export function fromRoot(...segments: string[]): string;
export function git(
  args: readonly string[],
  options?: { cwd?: string },
): string;
export function readManifest(pack: string, packsDir?: string): Manifest;
export function readHookInput(): Record<string, unknown>;
