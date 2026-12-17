import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { formatSlowTests } from "../../scripts/report-slow-tests.mjs";

const script = fileURLToPath(
  new URL("../../scripts/report-slow-tests.mjs", import.meta.url),
);

// Vitest's JUnit reporter puts nested describe names on test cases and
// emits a single testsuite per file, with no testcase file attribute.
const junit = `<?xml version="1.0" encoding="UTF-8" ?>
<testsuites name="vitest tests" tests="2" failures="0" errors="0" time="1.25">
    <testsuite name="tests/foo|bar&amp;baz\`_&lt;em&gt;.test.ts" timestamp="2026-12-17T00:00:00.000Z" hostname="runner" tests="2" failures="0" errors="0" skipped="0" time="1.25">
        <testcase classname="tests/foo|bar&amp;baz\`_&lt;em&gt;.test.ts" name="first group &gt; first test" time="0.05">
            <system-out>
Output including &lt;testsuite name=&quot;fake&quot; time=&quot;100&quot;&gt;
            </system-out>
        </testcase>
        <testcase classname="tests/foo|bar&amp;baz\`_&lt;em&gt;.test.ts" name="second group &gt; second test" time="0.1">
        </testcase>
    </testsuite>
</testsuites>
`;

describe("slow test table", () => {
  it.each([
    { minLength: 11, maxLength: 30 },
    { minLength: 1, maxLength: 9 },
  ])(
    "lists up to ten of $minLength–$maxLength files by descending duration",
    (length) => {
      fc.assert(
        fc.property(
          fc.uniqueArray(fc.integer({ min: 1, max: 100_000 }), length),
          (milliseconds) => {
            const files = milliseconds.map((time) => ({
              file: `file${time}`,
              seconds: time / 1000,
            }));
            const rows = formatSlowTests(files)
              .split("\n")
              .filter((line) => line.startsWith("| file"));
            expect(rows).toEqual(
              [...milliseconds]
                .sort((a, b) => b - a)
                .slice(0, 10)
                .map((time) => `| file${time} | ${(time / 1000).toFixed(3)} |`),
            );
          },
        ),
      );
    },
  );
});

describe("slow test report command", () => {
  let directory: string;
  let junitPath: string;
  let summaryPath: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "slow-tests-"));
    junitPath = join(directory, "junit.xml");
    summaryPath = join(directory, "summary.md");
    writeFileSync(summaryPath, "Earlier summary\n");
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  function run(seconds: string, shard: string, summary = summaryPath) {
    const result = spawnSync(
      process.execPath,
      [script, junitPath, seconds, shard],
      {
        encoding: "utf8",
        env: { ...process.env, GITHUB_STEP_SUMMARY: summary || undefined },
      },
    );
    expect(result.error).toBeUndefined();
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    return result.stdout;
  }

  it("appends the Vitest suite duration and escapes XML and Markdown characters", () => {
    writeFileSync(junitPath, junit);
    expect(run("not measured", "1")).toBe("");
    const summary = readFileSync(summaryPath, "utf8");
    expect(summary).toContain("Earlier summary\n\n### Slowest test files");
    expect(
      summary.split("\n").filter((line) => line.startsWith("| tests")),
    ).toEqual([
      "| tests/foo&#124;bar&#38;baz&#96;&#95;&#60;em&#62;.test.ts | 1.250 |",
    ]);
  });

  it.each([
    { shard: "1", budget: "87", over: "87.001" },
    { shard: "2", budget: "97.5", over: "97.501" },
  ])(
    "warns only above shard $shard's budget even without JUnit",
    ({ shard, budget, over }) => {
      expect(run(budget, shard)).toBe("");
      expect(run(over, shard)).toContain(
        `::warning::Tools shard ${shard} Vitest step took ${over} s, exceeding its ${budget} s budget.`,
      );
      expect(readFileSync(summaryPath, "utf8")).toBe("Earlier summary\n");
    },
  );

  it("keeps the warning and leaves the summary intact when JUnit is truncated", () => {
    writeFileSync(junitPath, junit.replace("</testsuites>", ""));
    expect(run("88", "1")).toContain("::warning::");
    expect(readFileSync(summaryPath, "utf8")).toBe("Earlier summary\n");
  });

  it("still reports files when the elapsed time is missing", () => {
    writeFileSync(junitPath, junit);
    expect(run("", "1")).toBe("");
    expect(readFileSync(summaryPath, "utf8")).toContain("1.250");
  });

  it("exits successfully for an unknown shard or an unavailable summary", () => {
    writeFileSync(junitPath, junit);
    expect(run("200", "unknown")).toBe("");
    expect(run("88", "1", "")).toContain("::warning::");
    expect(run("88", "1", directory)).toContain("::warning::");
    expect(readFileSync(summaryPath, "utf8")).toBe("Earlier summary\n");
  });
});
