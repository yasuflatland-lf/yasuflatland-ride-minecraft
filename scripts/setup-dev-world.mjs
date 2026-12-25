// Register the four packs in the dev world. The main Resource Pack and the Behavior
// Pack's dependency on it get a fresh dev-only version on every run (ADR 0062),
// so the world lists the same versions that server/compose.yaml serves.
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, sep } from "node:path";
import { readCounter, writeDevManifests } from "./dev-pack-version.mjs";
import { fromRoot, git, readManifest, repoRoot } from "./lib/repo.mjs";

function otherWorktrees() {
  let listing;
  try {
    listing = git(["worktree", "list", "--porcelain"]);
  } catch {
    return [];
  }
  const paths = listing
    .split("\n")
    .filter((line) => line.startsWith("worktree "))
    .map((line) => line.slice("worktree ".length));
  // Git lists canonical paths, including for linked worktrees nested inside the main one.
  const root = realpathSync(repoRoot);
  const current = paths
    .filter((path) => root === path || root.startsWith(path + sep))
    .sort((a, b) => b.length - a.length)[0];
  const others = [];
  for (const path of paths) {
    if (path === current) continue;
    try {
      const counter = readCounter(
        readFileSync(join(path, "server/data/dev-pack-version.json"), "utf8"),
      );
      if (counter > 0) others.push({ path, counter });
    } catch {
      // Skip worktrees with no state file, an unreadable file, or a missing directory.
    }
  }
  return others;
}

const { version, resourcePack, behaviorPack, testBehaviorPack, warnings } =
  writeDevManifests({
    packsDir: fromRoot("packs"),
    dataDir: fromRoot("server/data"),
    others: otherWorktrees(),
  });
const bp = behaviorPack.header;
const rp = resourcePack.header;
const testBp = testBehaviorPack.header;
const testRp = readManifest("yasu_ride_test_rp").header;
const dir = "server/data/worlds/yasuflatland-ride-dev";
mkdirSync(fromRoot(dir), { recursive: true });
writeFileSync(
  fromRoot(dir, "world_behavior_packs.json"),
  JSON.stringify([
    { pack_id: bp.uuid, version: bp.version },
    { pack_id: testBp.uuid, version: testBp.version },
  ]),
);
writeFileSync(
  fromRoot(dir, "world_resource_packs.json"),
  JSON.stringify([
    { pack_id: rp.uuid, version: rp.version },
    { pack_id: testRp.uuid, version: testRp.version },
  ]),
);
console.log(
  `registered packs in ${dir}; serving the Resource Pack as ${version.join(".")}`,
);
for (const warning of warnings) console.warn(`warning: ${warning}`);
