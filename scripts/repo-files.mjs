import { lstatSync } from "node:fs";
import { fromRoot, git } from "./lib/repo.mjs";

// Untracked files that are not ignored count too, so a file added before its
// first commit is checked like the rest. Git also lists directory links (for
// example inside an untracked package store), which cannot be read as files.
export function listRepoFiles() {
  const listed = git([
    "ls-files",
    "-z",
    "--cached",
    "--others",
    "--exclude-standard",
  ])
    .split("\0")
    .filter(Boolean);
  return [...new Set(listed)].filter((relPath) => {
    try {
      return lstatSync(fromRoot(relPath)).isFile();
    } catch {
      return false;
    }
  });
}
