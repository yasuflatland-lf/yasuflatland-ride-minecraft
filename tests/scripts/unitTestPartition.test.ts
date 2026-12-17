import { globSync, readFileSync } from "node:fs";
import { matchesGlob, sep } from "node:path";
import { expect, it } from "vitest";
import { parseCLI } from "vitest/node";

interface Selection {
  filters: string[];
  excludes: string[];
}

function readSelection(workflow: string, job: string): Selection {
  const section = workflow
    .split(/^ {2}(?=[\w-]+:)/m)
    .find((block) => block.startsWith(`${job}:\n`));
  const commands = [
    ...(section ?? "").matchAll(
      /^ {6}(?:- | {2})run: pnpm exec (vitest run .+)$/gm,
    ),
  ];
  const command = commands[0]?.[1];
  if (!section || !command || commands.length !== 1) {
    throw new Error(`Expected one Vitest run command in '${job}'`);
  }

  const shardList = section.match(/^ {8}shard: \[([\d, ]+)\]$/m)?.[1];
  const shards = shardList?.split(",").map(Number) ?? [];
  expect(shards.sort(), `Expected shards 1 and 2 in '${job}'`).toEqual([1, 2]);

  const expand = (value: string, shard: number) =>
    value.replaceAll(/\$\{\{ matrix\.shard \}\}/g, String(shard));
  const first = parseCLI(expand(command, 1));
  for (const shard of shards) {
    const { filter, options } = parseCLI(expand(command, shard));
    expect(options.shard, `Expected shard ${shard} in '${job}'`).toBe(
      `${shard}/${shards.length}`,
    );
    expect(filter).toEqual(first.filter);
    expect(options.exclude).toEqual(first.options.exclude);
    if (job === "tools") {
      const junit = `test-results/junit-tools-${shard}.xml`;
      expect(options.reporter).toContain("junit");
      expect(options.outputFile).toMatchObject({ junit });
      const expanded = expand(section, shard);
      expect(expanded.match(/^ {10}files: (.+)$/m)?.[1]).toBe(junit);
      const report = expanded
        .split(/^ {6}- /m)
        .find((step) => step.includes("node scripts/report-slow-tests.mjs "));
      expect(report).toMatch(/^ {8}if: always\(\)$/m);
      const args = report?.match(
        /^ {8}run: 'node scripts\/report-slow-tests\.mjs (\S+) ".+" (\S+)'$/m,
      );
      expect(args?.slice(1)).toEqual([junit, String(shard)]);
    }
  }
  return {
    filters: first.filter.map((value) => value.toLocaleLowerCase()),
    excludes: first.options.exclude ?? [],
  };
}

function selects(file: string, { filters, excludes }: Selection): boolean {
  const path = file.toLocaleLowerCase();
  return (
    (filters.length === 0 || filters.some((filter) => path.includes(filter))) &&
    !excludes.some((glob) => matchesGlob(file, glob))
  );
}

it("runs every unit test file in exactly one CI shard", () => {
  const workflow = readFileSync(
    ".github/workflows/unit-test.yml",
    "utf8",
  ).replaceAll("\r\n", "\n");
  const tools = readSelection(workflow, "tools");
  const test = readSelection(workflow, "test");
  expect(
    tools.filters,
    "Expected positional filters in 'tools'",
  ).not.toHaveLength(0);
  expect(test.excludes, "Expected --exclude globs in 'test'").not.toHaveLength(
    0,
  );

  const files = globSync("tests/**/*.test.ts").sort();
  expect(files, "Expected unit test files under tests/").not.toHaveLength(0);

  const failures = [];
  for (const file of files) {
    const path = file.replaceAll(sep, "/");
    const inTools = selects(path, tools);
    const inTest = selects(path, test);
    if (inTools && inTest) failures.push(`${path} runs in both tools and test`);
    if (!inTools && !inTest)
      failures.push(`${path} runs in neither tools nor test`);
  }
  expect(failures, failures.join("\n")).toEqual([]);
});
