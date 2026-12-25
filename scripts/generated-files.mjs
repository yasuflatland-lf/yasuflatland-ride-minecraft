import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fromRoot, repoRoot } from "./lib/repo.mjs";

export function generatedStatus() {
  return JSON.parse(
    execFileSync("python3", ["-I", "tools/run_generators.py", "--status"], {
      cwd: repoRoot,
      encoding: "utf8",
    }),
  );
}

export function ensureBuild() {
  const bundles = [
    fromRoot("packs/yasu_ride_bp/scripts/main.js"),
    fromRoot("packs/yasu_ride_test_bp/scripts/main.js"),
  ];
  const inputs = [
    fromRoot("scripts/build.mjs"),
    fromRoot("scripts/generated-files.mjs"),
    fromRoot("package.json"),
    fromRoot("pnpm-lock.yaml"),
    fromRoot("tsconfig.json"),
    fromRoot(".cache/generated/stamp.json"),
    ...readdirSync(fromRoot("src"), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name)),
  ];
  const fresh = generatedStatus().fresh;
  const builtAt = Math.min(
    ...bundles.map((path) => (existsSync(path) ? statSync(path).mtimeMs : 0)),
  );
  if (
    !fresh ||
    inputs.some((path) => existsSync(path) && statSync(path).mtimeMs > builtAt)
  ) {
    execFileSync(process.execPath, ["scripts/build.mjs"], {
      cwd: repoRoot,
      stdio: "inherit",
    });
  }
}
