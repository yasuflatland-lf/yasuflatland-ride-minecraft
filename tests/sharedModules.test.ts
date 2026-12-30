import { globSync, readFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

it("every shared module is imported by two features or by shared", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const files = globSync("src/{domain,application,infrastructure}/*/**/*.ts", {
    cwd: root,
    exclude: ["**/testHooks/**"],
  });
  const importers = new Map<string, Set<string>>();
  for (const file of files) {
    if (file.split(sep)[2] === "shared") importers.set(file, new Set());
  }
  expect(importers.size).toBeGreaterThan(0);

  for (const file of files) {
    const feature = file.split(sep)[2];
    if (!feature) continue;
    const source = readFileSync(join(root, file), "utf8");
    for (const [, specifier] of source.matchAll(
      /\b(?:from|import)\s*\(?\s*["'](\.[^"']+)["']/g,
    )) {
      if (!specifier) continue;
      const target = join(dirname(file), specifier);
      const module = target.endsWith(".ts") ? target : `${target}.ts`;
      const users =
        importers.get(module) ?? importers.get(join(target, "index.ts"));
      users?.add(feature);
    }
  }

  const singleFeature = [...importers]
    .filter(([, features]) => features.size === 1 && !features.has("shared"))
    .map(([file]) => file)
    .sort();
  const sharedAheadOfSecondFeature = [
    // Delete this entry when #3395 adds the build feature as a second user.
    join("src", "infrastructure", "shared", "engine", "dropSweep.ts"),
  ];
  expect(singleFeature).toEqual(sharedAheadOfSecondFeature);
});
