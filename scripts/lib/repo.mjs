import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

export const repoRoot = path.resolve(
  process.env.YASU_RIDE_ROOT || path.join(import.meta.dirname, "../.."),
);

export function fromRoot(...segments) {
  return path.join(repoRoot, ...segments);
}

export const DEV_CONTAINER = "yasuflatland-ride-bds";
export const COMPOSE_FILE = fromRoot("server/compose.yaml");

export function git(args, options) {
  return execFileSync("git", args, {
    cwd: options?.cwd ?? repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export function readManifest(pack, packsDir = fromRoot("packs")) {
  return JSON.parse(
    readFileSync(path.join(packsDir, pack, "manifest.json"), "utf8"),
  );
}

export function readHookInput() {
  try {
    const input = JSON.parse(readFileSync(0, "utf8"));
    return input !== null && typeof input === "object" && !Array.isArray(input)
      ? input
      : {};
  } catch {
    return {};
  }
}
