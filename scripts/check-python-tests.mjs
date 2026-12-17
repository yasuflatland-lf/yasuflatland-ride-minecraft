import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import rules from "./python-tests.json" with { type: "json" };

const root = path.resolve(import.meta.dirname, "..");

// Keep regex literals intact so quotes and comment markers cannot hide later code.
// Snippets can occur in any TypeScript string, so we scan all except "python3"
// as Python. Even a test title mentioning build_car() can trigger the rule.
const tsTokens =
  /\/\/[^\n]*|\/\*[\s\S]*?\*\/|(?<=(?:^|[(=,:[!&|?{};]|=>|\breturn)\s*)\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\/|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|`(?:\\[\s\S]|[^`\\])*`|\\[\s\S]|\w+|\S/g;
const pythonTokens =
  /#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\w+|\S/g;
const stringEscapes = { n: "\n", t: "\t", "\\": "\\" };

function* tokens(text, python) {
  for (const [token] of text.matchAll(python ? pythonTokens : tsTokens)) {
    if (python ? token.startsWith("#") : /^\/[/*]/.test(token)) continue;
    if (!python && /^['"`]/.test(token) && token.slice(1, -1) !== "python3") {
      const source = token
        .slice(1, -1)
        .replace(/\\([nt\\])/g, (_, code) => stringEscapes[code]);
      yield* tokens(source, true);
    } else {
      yield token;
    }
  }
}

// Only a keyword on this call counts. A nested call may disable its own textures.
function disablesTextures(words, start) {
  let depth = 0;
  for (let i = start; i < words.length; i++) {
    const word = words[i];
    if ("([{".includes(word)) depth++;
    if (")]}".includes(word)) {
      if (depth === 0) break;
      depth--;
    }
    if (
      depth === 0 &&
      (i === start || words[i - 1] === ",") &&
      word === "textures" &&
      words[i + 1] === "=" &&
      words[i + 2] === "False" &&
      [",", ")"].includes(words[i + 3])
    )
      return true;
  }
  return false;
}

export function checkFile(file, text, config = rules) {
  const limit = config.launches[file]?.count ?? 0;
  if (text === undefined) {
    if (!Object.hasOwn(config.launches, file)) return [];
    return [
      `${file}: missing file. Remove the entry from scripts/python-tests.json.`,
    ];
  }
  const builders = config.heavyBuilders.filter(
    ({ name, allowedFiles }) =>
      text.includes(name) && !allowedFiles.includes(file),
  );
  if (!limit && !builders.length && !text.includes("python3")) return [];

  const violations = [];
  const words = [...tokens(text, file.endsWith(".py"))];
  for (const builder of builders) {
    const painted = words.some(
      (word, i) =>
        word === builder.name &&
        words[i - 1] !== "def" &&
        words[i + 1] === "(" &&
        !disablesTextures(words, i + 2),
    );
    if (painted) {
      violations.push(
        `${file}: use ${builder.replacement} or ${builder.name}(textures=False).`,
      );
    }
  }
  const count = words.filter((word) =>
    /^("python3"|'python3'|`python3`)$/.test(word),
  ).length;
  if (count !== limit) {
    const advice =
      count > limit
        ? "Use startPythonWorker()."
        : "Lower or remove the entry in scripts/python-tests.json.";
    violations.push(
      `${file}: ${count} direct python3 launches (limit ${limit}). ${advice}`,
    );
  }
  return violations;
}

function relativePath(file) {
  return path.relative(root, file).split(path.sep).join("/");
}

function editedFiles() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return [];
  }
  const file = input?.tool_input?.file_path;
  if (typeof file !== "string") return [];
  const relative = relativePath(path.resolve(root, file));
  return relative.startsWith("tests/") ? [relative] : [];
}

function allFiles() {
  const files = new Set(Object.keys(rules.launches));
  function visit(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory() && entry.name !== "__pycache__") visit(file);
      if (entry.isFile()) files.add(relativePath(file));
    }
  }
  visit(path.join(root, "tests"));
  return files;
}

if (import.meta.main) {
  const hook = process.argv[2] === "--hook";
  for (const file of hook ? editedFiles() : allFiles()) {
    const absolute = path.join(root, file);
    const text = statSync(absolute, { throwIfNoEntry: false })?.isFile()
      ? readFileSync(absolute, "utf8")
      : undefined;
    for (const message of checkFile(file, text)) {
      console.error(message);
      process.exitCode = hook ? 2 : 1;
    }
  }
}
