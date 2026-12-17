import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Warm-cache Vitest step medians on ubuntu-latest, run 49965207547, attempts 1–5.
const SHARD_MEDIAN_SECONDS = new Map([
  ["1", 58],
  ["2", 65],
]);

const SLOWEST_FILE_LIMIT = 10;

const XML_ENTITIES = { amp: "&", apos: "'", gt: ">", lt: "<", quot: '"' };

// Number("") is 0, so a blank value must not read as zero seconds.
function parseSeconds(text) {
  return text?.trim() ? Number(text) : NaN;
}

function readTestFiles(xml) {
  if (!xml.trim().endsWith("</testsuites>"))
    throw new Error("truncated JUnit report");

  // Vitest escapes angle brackets in attribute values and test output.
  const files = [];
  for (const [tag] of xml.matchAll(/<testsuite [^>]*>/g)) {
    const { name, time } = Object.fromEntries(
      [...tag.matchAll(/ ([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [
        key,
        value,
      ]),
    );
    if (name === "vitest unhandled errors") continue;
    const seconds = parseSeconds(time);
    if (!name) throw new Error("missing suite name");
    if (!Number.isFinite(seconds) || seconds < 0) {
      throw new Error(`invalid time for suite ${name}`);
    }
    const file = name.replace(
      /&(amp|apos|gt|lt|quot);/g,
      (_, entity) => XML_ENTITIES[entity],
    );
    files.push({ file, seconds });
  }
  if (!files.length) throw new Error("no test suites");
  return files;
}

export function formatSlowTests(files) {
  const rows = files
    .toSorted((a, b) => b.seconds - a.seconds)
    .slice(0, SLOWEST_FILE_LIMIT)
    .map(({ file, seconds }) => {
      // Entities render as literal punctuation, including pipes, backticks, and HTML.
      const label = file.replace(
        /[|`*_[\]\\~<>&\r\n]/g,
        (character) => `&#${character.charCodeAt(0)};`,
      );
      return `| ${label} | ${seconds.toFixed(3)} |`;
    });
  return [
    "",
    "### Slowest test files",
    "",
    "| File | Vitest execution time including hooks (s) |",
    "| --- | ---: |",
    ...rows,
    "",
  ].join("\n");
}

function main(junitPath, elapsedSeconds, shard) {
  function notice(reason) {
    const message = `Skipping slow test table for ${junitPath || "(missing)"}: ${reason}`;
    console.log(
      `::notice::${message.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A")}`,
    );
  }

  const median = SHARD_MEDIAN_SECONDS.get(shard);
  if (median === undefined) return notice(`unknown shard ${shard}`);

  const budget = 1.5 * median;
  const elapsed = parseSeconds(elapsedSeconds);
  if (Number.isFinite(elapsed) && elapsed > budget) {
    console.log(
      `::warning::Tools shard ${shard} Vitest step took ${elapsed} s, exceeding its ${budget} s budget.`,
    );
  }

  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!junitPath) return notice("missing JUnit path");
  if (!summaryPath) return notice("missing GITHUB_STEP_SUMMARY");

  let files;
  try {
    files = readTestFiles(readFileSync(junitPath, "utf8"));
  } catch (error) {
    return notice(`cannot read JUnit: ${error.message}`);
  }
  try {
    appendFileSync(summaryPath, formatSlowTests(files));
  } catch (error) {
    notice(`cannot append summary: ${error.message}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(...process.argv.slice(2));
}
