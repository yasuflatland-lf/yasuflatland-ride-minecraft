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
  if (!command || commands.length !== 1) {
    throw new Error(`Expected one Vitest run command in '${job}'`);
  }

  // Expand matrix expressions so their whitespace does not become CLI arguments.
  const { filter, options } = parseCLI(
    command.replace(/\$\{\{[^}]+\}\}/g, "1"),
  );
  return {
    filters: filter.map((value) => value.toLocaleLowerCase()),
    excludes: options.exclude ?? [],
  };
}

function selects(file: string, { filters, excludes }: Selection): boolean {
  const path = file.toLocaleLowerCase();
  return (
    (filters.length === 0 || filters.some((filter) => path.includes(filter))) &&
    !excludes.some((glob) => matchesGlob(file, glob))
  );
}

it("runs every unit test file in exactly one CI job", () => {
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
