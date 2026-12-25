import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import * as fc from "fast-check";
import { afterEach, expect, it } from "vitest";
import {
  fromRoot,
  git,
  readManifest,
  repoRoot,
} from "../../scripts/lib/repo.mjs";

const dirs: string[] = [];

function emptyDir() {
  const dir = mkdtempSync(path.join(tmpdir(), "repo-"));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true });
});

it("joins segments inside the repository", () => {
  const segment = fc.stringMatching(/^[a-zA-Z0-9_-]+$/);
  fc.assert(
    fc.property(fc.array(segment), (segments) => {
      const result = fromRoot(...segments);
      expect(result).toBe(path.join(repoRoot, ...segments));
      expect(
        result === repoRoot || result.startsWith(repoRoot + path.sep),
      ).toBe(true);
    }),
  );
});

it("reports git's own reason when a command fails", () => {
  expect(() =>
    git(["ls-tree", "-d", "--name-only", "refs/tags/no-such-tag", "packs/"]),
  ).toThrow(/fatal: .*no-such-tag/);
});

it("reads the committed Resource Pack manifest and throws for a missing pack", () => {
  expect(readManifest("yasu_ride_rp").header.uuid).toBe(
    "b5d52b53-d112-4da1-9c1a-b95db192f94a",
  );
  expect(() => readManifest("x", emptyDir())).toThrow();
});

it("checks relative CLI files from the caller's working directory", () => {
  const cwd = emptyDir();
  const file = "language-check.txt";
  writeFileSync(path.join(cwd, file), String.fromCodePoint(0x4e00));
  const result = spawnSync(
    process.execPath,
    [fromRoot("scripts/check-language.mjs"), file],
    { cwd },
  );
  expect(result.status).toBe(1);
});

it("accepts only JSON objects on hook stdin", () => {
  const invalid = fc.string().filter((text) => {
    try {
      JSON.parse(text);
      return false;
    } catch {
      return true;
    }
  });
  const scalars = fc.oneof(
    fc.constant(null),
    fc.boolean(),
    fc.double(),
    fc.string(),
  );
  const malformed = fc
    .tuple(fc.constantFrom("{", "["), fc.string())
    .map(([prefix, text]) => `${prefix}!${text}`);
  const nonObjects = fc.oneof(
    fc.constant(""),
    invalid,
    malformed,
    scalars.map((value) => JSON.stringify(value)),
    fc.array(fc.jsonValue()).map((value) => JSON.stringify(value)),
  );
  const inputs = fc.oneof(
    nonObjects.map((text) => [text, {}] as const),
    fc.dictionary(fc.string(), fc.jsonValue()).map((value) => {
      const text = JSON.stringify(value);
      return [text, JSON.parse(text)] as const;
    }),
  );
  fc.assert(
    fc.property(inputs, ([input, expected]) => {
      const result = spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          "import { readHookInput } from './scripts/lib/repo.mjs'; console.log(JSON.stringify(readHookInput()));",
        ],
        { input, encoding: "utf8" },
      );
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual(expected);
    }),
  );
}, 60000);

it("uses the module's repository unless the environment overrides it", () => {
  const env = { ...process.env };
  delete env.YASU_RIDE_ROOT;
  const args = [
    "--input-type=module",
    "-e",
    "import { repoRoot } from './scripts/lib/repo.mjs'; console.log(repoRoot);",
  ];
  const dir = emptyDir();
  for (const override of [undefined, "", dir]) {
    if (override !== undefined) env.YASU_RIDE_ROOT = override;
    const result = spawnSync(process.execPath, args, { env, encoding: "utf8" });
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe(
      override || path.resolve(import.meta.dirname, "../.."),
    );
  }
});
