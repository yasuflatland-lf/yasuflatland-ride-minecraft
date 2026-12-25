import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";
import { DEV_PATCH_BASE, timeFloor } from "../../scripts/dev-pack-version.mjs";

function withoutGitEnv() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  );
}

function copyManifests(root: string) {
  const packs = [
    "yasu_ride_bp",
    "yasu_ride_rp",
    "yasu_ride_test_bp",
    "yasu_ride_test_rp",
  ];
  for (const pack of packs) {
    const folder = join(root, "packs", pack);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      join(folder, "manifest.json"),
      readFileSync(`packs/${pack}/manifest.json`),
    );
  }
}

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));

function setupWorld(root: string) {
  return spawnSync(process.execPath, [resolve("scripts/setup-dev-world.mjs")], {
    cwd: tmpdir(),
    env: { ...withoutGitEnv(), YASU_RIDE_ROOT: root },
    encoding: "utf8",
  });
}

it("registers both Resource Packs and preserves the test pack's committed version", () => {
  const root = mkdtempSync(join(tmpdir(), "cutout-dev-world-"));
  try {
    copyManifests(root);
    const testPath = join(root, "packs/yasu_ride_test_rp/manifest.json");
    const testManifest = read(testPath);
    testManifest.header.version = [0, 1, 7];
    for (const module of testManifest.modules) module.version = [0, 1, 7];
    writeFileSync(testPath, JSON.stringify(testManifest));
    let previousPatch = 10000;
    for (let run = 1; run <= 2; run++) {
      const result = setupWorld(root);
      expect(result.status).toBe(0);
      expect(result.stdout).toMatch(
        /^registered packs in server\/data\/worlds\/yasuflatland-ride-dev; serving the Resource Pack as \d+\.\d+\.\d+\n$/,
      );
      if (run === 1) {
        expect(result.stderr).toMatch(/^warning: .*no counter state.*\n$/);
      } else {
        expect(result.stderr).toBe("");
      }
      const manifests = join(root, "server/data/dev-manifests");
      const bp = read(join(manifests, "yasu_ride_bp/manifest.json"));
      const testBp = read(join(manifests, "yasu_ride_test_bp/manifest.json"));
      expect(testBp.dependencies).toContainEqual({
        uuid: bp.header.uuid,
        version: bp.header.version,
      });
      const world = join(root, "server/data/worlds/yasuflatland-ride-dev");
      const main = read(
        join(root, "server/data/dev-manifests/yasu_ride_rp/manifest.json"),
      );
      expect(main.header.version[2]).toBeGreaterThan(previousPatch);
      previousPatch = main.header.version[2];
      expect(read(join(world, "world_resource_packs.json"))).toEqual([
        { pack_id: main.header.uuid, version: main.header.version },
        { pack_id: testManifest.header.uuid, version: [0, 1, 7] },
      ]);
      expect(read(join(world, "world_behavior_packs.json"))).toEqual(
        ["yasu_ride_bp", "yasu_ride_test_bp"].map((pack) => {
          const manifest = read(join(root, "packs", pack, "manifest.json"));
          return {
            pack_id: manifest.header.uuid,
            version: manifest.header.version,
          };
        }),
      );
      expect(read(testPath)).toEqual(testManifest);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("warns about the main and sibling worktrees from a nested linked worktree without changing their counters", () => {
  // Git reports canonical paths, including /private/var for /var on macOS.
  const root = realpathSync(mkdtempSync(join(tmpdir(), "dev-worktrees-")));
  const main = join(root, "main");
  const nested = join(main, "nested");
  const sibling = join(root, "sibling");
  const env = withoutGitEnv();
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: main, env, stdio: "pipe" });
  const writeCounter = (worktree: string, counter: number) => {
    const path = join(worktree, "server/data/dev-pack-version.json");
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify({ counter }));
    return path;
  };

  try {
    mkdirSync(main);
    git("init");
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      "commit",
      "--allow-empty",
      "-m",
      "Initial commit",
    );
    git("worktree", "add", "--detach", nested);
    git("worktree", "add", "--detach", sibling);
    copyManifests(nested);
    const otherStates = [main, sibling].map((worktree) => {
      const path = writeCounter(worktree, 50000);
      return { path, before: readFileSync(path) };
    });
    const previous = 100;
    writeCounter(nested, previous);

    const expectedPatch = (now: number) =>
      DEV_PATCH_BASE + Math.max(previous + 1, timeFloor(now));
    const earliest = expectedPatch(Date.now());
    const alias = join(root, "alias");
    symlinkSync(nested, alias, "dir");
    const result = setupWorld(alias);
    const latest = expectedPatch(Date.now());
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain(nested);
    expect(result.stderr).not.toContain("no counter state");
    const warnings = result.stderr.trim().split("\n");
    expect(warnings).toHaveLength(2);
    for (const worktree of [main, sibling]) {
      expect(warnings).toContainEqual(
        expect.stringContaining(`served by ${worktree}.`),
      );
    }
    for (const warning of warnings) expect(warning).toMatch(/^warning: /);

    const manifest = read(
      join(nested, "server/data/dev-manifests/yasu_ride_rp/manifest.json"),
    );
    const patch = manifest.header.version[2];
    expect(patch).toBeGreaterThanOrEqual(earliest);
    expect(patch).toBeLessThanOrEqual(latest);
    expect(patch).toBeLessThan(60000);
    for (const { path, before } of otherStates) {
      expect(readFileSync(path)).toEqual(before);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
