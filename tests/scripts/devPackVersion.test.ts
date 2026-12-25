import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  DEV_EPOCH_MS,
  DEV_PATCH_BASE,
  DEV_PATCH_MAX,
  devPackVersion,
  RESOURCE_PACK_UUID,
  readCounter,
  rewriteBehaviorPack,
  rewriteResourcePack,
  rewriteTestBehaviorPack,
  servedBeforeWarnings,
  timeFloor,
  writeDevManifests,
} from "../../scripts/dev-pack-version.mjs";

const dependsOnResourcePack = (dependency: object) =>
  "uuid" in dependency && dependency.uuid === RESOURCE_PACK_UUID;

const version = fc.tuple(fc.nat(), fc.nat(), fc.nat());
const counter = fc.integer({ min: 0, max: 1_000_000 });
const positiveCounter = fc.integer({ min: 1, max: 1_000_000 });
const worktrees = fc.array(fc.record({ path: fc.uuid(), counter }));
const uuid = fc.uuid();

const resourcePack = fc.record({
  format_version: fc.constant(2),
  header: fc.record({
    name: fc.string(),
    uuid,
    version,
    min_engine_version: version,
  }),
  modules: fc.array(fc.record({ type: fc.string(), uuid, version }), {
    minLength: 1,
    maxLength: 3,
  }),
  dependencies: fc.array(fc.record({ uuid, version })),
});

const behaviorPack = fc.record({
  format_version: fc.constant(2),
  header: fc.record({ name: fc.string(), uuid, version }),
  modules: fc.array(fc.record({ type: fc.string(), uuid, version })),
  dependencies: fc.array(
    fc.oneof(
      fc.record({ module_name: fc.string(), version: fc.string() }),
      fc.record({ uuid, version }),
      fc.record({ uuid: fc.constant(RESOURCE_PACK_UUID), version }),
    ),
  ),
});

describe("dev pack version", () => {
  it("floors elapsed hours and keeps a minimum of one", () => {
    expect(timeFloor(DEV_EPOCH_MS - 3_600_000)).toBe(1);
    expect(timeFloor(DEV_EPOCH_MS + 3 * 3_600_000 - 1)).toBe(2);
  });
  it("keeps the committed major and minor and puts the patch at or above the dev base", async () => {
    await fc.assert(
      fc.property(version, counter, (committed, count) => {
        const [major, minor, patch] = devPackVersion(committed, count);
        expect([major, minor]).toEqual(committed.slice(0, 2));
        expect(patch).toBeGreaterThanOrEqual(DEV_PATCH_BASE);
      }),
    );
  });

  it("is strictly greater than the previous dev version", async () => {
    await fc.assert(
      fc.property(version, counter, (committed, previous) => {
        const before = devPackVersion(
          committed,
          readCounter(JSON.stringify({ counter: previous })),
        );
        const after = devPackVersion(
          committed,
          readCounter(JSON.stringify({ counter: previous })) + 1,
        );
        expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
        expect(after[2]).toBeGreaterThan(before[2] ?? Number.POSITIVE_INFINITY);
      }),
    );
  });

  it("starts from zero when the state file is missing or corrupt", async () => {
    const corrupt = fc.oneof(
      fc.constant(undefined),
      fc.string().filter((text) => {
        try {
          JSON.parse(text);
          return false;
        } catch {
          return true;
        }
      }),
      fc
        .oneof(
          fc.integer({ max: 0 }),
          fc.double().filter((value) => !Number.isInteger(value)),
          fc.string(),
          fc.constant(null),
        )
        .map((value) => JSON.stringify({ counter: value })),
      fc.constantFrom("null", "[]", "{}", "42"),
    );
    await fc.assert(
      fc.property(corrupt, (text) => {
        expect(readCounter(text)).toBe(0);
      }),
    );
  });

  it("reads back a positive counter", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 20_000 }), (value) => {
        expect(readCounter(JSON.stringify({ counter: value }))).toBe(value);
      }),
    );
  });
});

describe("served version warnings", () => {
  it("warns for each worktree at or above the counter and for missing state", async () => {
    await fc.assert(
      fc.property(
        fc.oneof(fc.constant(0), positiveCounter),
        positiveCounter,
        worktrees,
        (previous, next, entries) => {
          const others = [...entries, { path: "/equal", counter: next }];
          const warnings = servedBeforeWarnings({
            previous,
            counter: next,
            others,
          });
          const reached = others.filter((other) => other.counter >= next);
          expect(warnings).toHaveLength(
            reached.length + Number(previous === 0),
          );
          for (const other of reached) {
            const line = warnings.find((warning) =>
              warning.includes(other.path),
            );
            expect(line).toContain(String(DEV_PATCH_BASE + next));
          }
          if (previous === 0) {
            expect(
              warnings.some((line) => line.includes("no counter state")),
            ).toBe(true);
          }
          for (const line of warnings) {
            expect(line).toMatch(
              /pnpm server:restart.*until no warning appears.*remove the pack.*cache\.$/,
            );
          }
        },
      ),
    );
  });

  it("stays silent with retained state and lower worktree counters", async () => {
    await fc.assert(
      fc.property(positiveCounter, worktrees, (previous, others) => {
        const next = Math.max(0, ...others.map((other) => other.counter)) + 1;
        expect(
          servedBeforeWarnings({ previous, counter: next, others }),
        ).toEqual([]);
      }),
    );
  });
});

describe("dev manifest rewrites", () => {
  it("copies the main header version into every matching test dependency only", async () => {
    await fc.assert(
      fc.property(
        behaviorPack,
        behaviorPack,
        fc.array(version, { minLength: 1 }),
        (test, main, versions) => {
          const matching = versions.map((version) => ({
            uuid: main.header.uuid,
            version,
          }));
          const manifest = {
            ...test,
            dependencies: [...test.dependencies, ...matching],
          };
          const original = structuredClone(manifest);
          const rewritten = rewriteTestBehaviorPack(manifest, main);
          expect(manifest).toEqual(original);
          expect(rewritten).toEqual({
            ...original,
            dependencies: original.dependencies.map((dependency) =>
              "uuid" in dependency && dependency.uuid === main.header.uuid
                ? { ...dependency, version: main.header.version }
                : dependency,
            ),
          });
          for (const dependency of rewritten.dependencies) {
            if ("uuid" in dependency && dependency.uuid === main.header.uuid) {
              expect(dependency.version).not.toBe(main.header.version);
            }
          }
        },
      ),
    );
  });

  it("sets the Resource Pack's header and module versions and nothing else", async () => {
    await fc.assert(
      fc.property(resourcePack, version, (manifest, dev) => {
        const original = structuredClone(manifest);
        const rewritten = rewriteResourcePack(manifest, dev);
        expect(manifest).toEqual(original);
        expect(rewritten.header.version).toEqual(dev);
        for (const module of rewritten.modules) {
          expect(module.version).toEqual(dev);
        }
        expect({
          ...rewritten,
          header: { ...rewritten.header, version: original.header.version },
          modules: rewritten.modules.map((module, index) => ({
            ...module,
            version: original.modules[index]?.version,
          })),
        }).toEqual(original);
      }),
    );
  });

  it("sets only the Behavior Pack's dependency on the Resource Pack", async () => {
    await fc.assert(
      fc.property(behaviorPack, version, (manifest, dev) => {
        const original = structuredClone(manifest);
        const rewritten = rewriteBehaviorPack(manifest, dev);
        expect(manifest).toEqual(original);
        expect(
          rewritten.dependencies.map((dependency, index) =>
            dependsOnResourcePack(dependency)
              ? original.dependencies[index]
              : dependency,
          ),
        ).toEqual(original.dependencies);
        expect({ ...rewritten, dependencies: [] }).toEqual({
          ...original,
          dependencies: [],
        });
        for (const dependency of rewritten.dependencies) {
          if (dependsOnResourcePack(dependency)) {
            expect(dependency.version).toEqual(dev);
          }
        }
      }),
    );
  });
});

describe("writing the dev manifests", () => {
  const packsDir = join(import.meta.dirname, "../../packs");
  const committedRp = JSON.parse(
    readFileSync(join(packsDir, "yasu_ride_rp/manifest.json"), "utf8"),
  );
  const dataDir = () => mkdtempSync(join(tmpdir(), "dev-pack-version-"));
  const readManifest = (dir: string, pack: string) =>
    JSON.parse(
      readFileSync(join(dir, "dev-manifests", pack, "manifest.json"), "utf8"),
    );

  it("writes the test dependency on the served main pack and preserves the committed bytes", () => {
    const dir = dataDir();
    const path = join(packsDir, "yasu_ride_test_bp/manifest.json");
    const before = readFileSync(path);
    const { testBehaviorPack } = writeDevManifests({ packsDir, dataDir: dir });
    const main = readManifest(dir, "yasu_ride_bp");
    const test = readManifest(dir, "yasu_ride_test_bp");
    expect(test).toEqual(testBehaviorPack);
    expect(test.dependencies).toContainEqual({
      uuid: main.header.uuid,
      version: main.header.version,
    });
    expect(readFileSync(path)).toEqual(before);
  });

  it("warns about a higher worktree counter without skipping a version", () => {
    const dir = dataDir();
    const options = {
      packsDir,
      dataDir: dir,
      now: 0,
      others: [{ path: "/w", counter: 5 }],
    };
    const state = join(dir, "dev-pack-version.json");
    writeFileSync(state, JSON.stringify({ counter: 2 }));
    const first = writeDevManifests(options);
    expect(first.version[2]).toBe(DEV_PATCH_BASE + 3);
    expect(first.warnings).toHaveLength(1);
    expect(first.warnings[0]).toContain("/w");
    writeFileSync(state, JSON.stringify({ counter: 9 }));
    const second = writeDevManifests(options);
    expect(second.version[2]).toBe(DEV_PATCH_BASE + 10);
    expect(second.warnings).toEqual([]);
  });

  it("counts up from 1 on each run and writes manifests that agree", () => {
    const dir = dataDir();
    const [major, minor] = committedRp.header.version;
    for (const expected of [1, 2, 3]) {
      const { version: dev } = writeDevManifests({
        packsDir,
        dataDir: dir,
        now: 0,
      });
      expect(dev).toEqual([major, minor, DEV_PATCH_BASE + expected]);
      const rp = readManifest(dir, "yasu_ride_rp");
      const bp = readManifest(dir, "yasu_ride_bp");
      expect(rp.header.version).toEqual(dev);
      expect(bp.dependencies.find(dependsOnResourcePack).version).toEqual(dev);
      expect(
        JSON.parse(readFileSync(join(dir, "dev-pack-version.json"), "utf8")),
      ).toEqual({ counter: expected });
    }
  });

  it.each([undefined, "{ not json"])(
    "uses the time floor with missing or corrupt state",
    (state) => {
      const dir = dataDir();
      if (state !== undefined)
        writeFileSync(join(dir, "dev-pack-version.json"), state);
      expect(
        writeDevManifests({
          packsDir,
          dataDir: dir,
          now: Date.UTC(2026, 0, 1) + 42 * 3_600_000 + 3_599_999,
        }).version[2],
      ).toBe(DEV_PATCH_BASE + 42);
    },
  );

  it("refuses a patch above the cap Bedrock accepts", () => {
    const dir = dataDir();
    writeFileSync(
      join(dir, "dev-pack-version.json"),
      JSON.stringify({ counter: DEV_PATCH_MAX - DEV_PATCH_BASE }),
    );
    expect(() =>
      writeDevManifests({ packsDir, dataDir: dir, now: DEV_EPOCH_MS }),
    ).toThrow(/Bedrock rejects/);
  });

  it("increments a counter above the time floor", () => {
    const dir = dataDir();
    writeFileSync(
      join(dir, "dev-pack-version.json"),
      JSON.stringify({ counter: 100 }),
    );
    expect(
      writeDevManifests({
        packsDir,
        dataDir: dir,
        now: Date.UTC(2026, 0, 1) + 42 * 3_600_000,
      }).version[2],
    ).toBe(DEV_PATCH_BASE + 101);
  });

  it("increases the patch on successive starts with retained state", async () => {
    await fc.assert(
      fc.property(
        fc.option(fc.integer({ min: 1, max: 20_000 }), { nil: undefined }),
        fc.nat({ max: 15_000 * 3_600_000 }),
        fc.nat({ max: 15_000 * 3_600_000 }),
        worktrees,
        (previous, start, elapsed, others) => {
          const patches = (otherWorktrees: typeof others) => {
            const dir = dataDir();
            if (previous !== undefined)
              writeFileSync(
                join(dir, "dev-pack-version.json"),
                JSON.stringify({ counter: previous }),
              );
            return [start, start + elapsed].map(
              (offset) =>
                writeDevManifests({
                  packsDir,
                  dataDir: dir,
                  others: otherWorktrees,
                  now: DEV_EPOCH_MS + offset,
                }).version[2],
            );
          };
          const [first, second] = patches(others);
          expect([first, second]).toEqual(patches([]));
          expect(second).toBeGreaterThan(first ?? Number.POSITIVE_INFINITY);
          expect(second).toBeLessThanOrEqual(DEV_PATCH_MAX);
        },
      ),
    );
  });

  it("leaves the committed Resource Pack manifest untouched", () => {
    writeDevManifests({ packsDir, dataDir: dataDir() });
    expect(
      JSON.parse(
        readFileSync(join(packsDir, "yasu_ride_rp/manifest.json"), "utf8"),
      ),
    ).toEqual(committedRp);
  });
});
