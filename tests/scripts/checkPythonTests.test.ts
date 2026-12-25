import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkFile } from "../../scripts/check-python-tests.mjs";

const file = "tests/example.test.ts";
const script = "scripts/check-python-tests.mjs";
const builder = "build_" + "car";
const painted = `${builder}()`;
const launch = 'spawn("py' + 'thon3", [])';
const limited = {
  heavyBuilders: [],
  launches: { [file]: { count: 1, reason: "cli" as const } },
};

describe("painted builds", () => {
  it("allows imports, shape checks and the two fixture paths", () => {
    expect(checkFile(file, `from model import ${builder}`)).toEqual([]);
    const shape = `${builder}(
      size(1, 2),
      textures = False,
    )`;
    expect(checkFile(file, shape)).toEqual([]);
    for (const path of [
      "tests/support/suv_fixtures.py",
      "tests/tools/suvFixtures.test.ts",
    ]) {
      expect(checkFile(path, painted)).toEqual([]);
    }
  });

  it.each([
    "",
    "\n textures=True,\n",
    "nested(textures=False)",
    "nested(1, textures=False)",
    "textures=False or True",
    "name='textures=False'",
  ])("rejects a painted call with %j", (args) => {
    const messages = checkFile(file, `model.${builder}(${args})`);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain("painted_car()");
    expect(messages[0]).toContain("textures=False");
  });

  it("checks each call independently", () => {
    const shape = `${builder}(textures=False)`;
    expect(checkFile(file, `${shape}; ${painted}`)).toHaveLength(1);
    expect(checkFile(file, `${painted}; ${shape}`)).toHaveLength(1);
  });
});

describe("comments and strings", () => {
  const both = `${painted}; ${launch}`;
  it.each(["import x\\n", "# comment\\n", "\\t"])(
    "detects a call after %j in a TypeScript string",
    (prefix) => {
      const source = `python.run("${prefix}${painted}")`;
      expect(checkFile(file, source)).toHaveLength(1);
    },
  );

  it("keeps a literal backslash followed by n inside a Python comment", () => {
    expect(checkFile(file, `python.run("# comment\\\\n${painted}")`)).toEqual(
      [],
    );
  });

  it("keeps code after a regex ending in an escaped slash", () => {
    const source = `x.match(/a\\//); python.run("${painted}")`;
    expect(checkFile(file, source)).toHaveLength(1);
  });

  it.each(['/["#]/', "/[/*]/", "/[`#]/"])(
    "reports both violations after %s",
    (regex) => {
      const source = `const x = ${regex}; ${both}; /* end \` */`;
      const messages = checkFile(file, source);
      expect(messages).toHaveLength(2);
      expect(messages.join("\n")).toContain("painted_car()");
      expect(messages.join("\n")).toContain("startPythonWorker()");
    },
  );

  it("ignores both patterns in TypeScript and Python comments", () => {
    expect(checkFile(file, `// ${both}\n/*\n${both}\n*/`)).toEqual([]);
    expect(checkFile("tests/example.py", `# ${both}`)).toEqual([]);
    expect(checkFile(file, `const script = \`# ${both}\npass\`;`)).toEqual([]);
  });

  it("ignores a commented-out option without hiding the next call", () => {
    const source = `script = \`${builder}( # textures=False
    )
    # ${both}
    ${launch}\``;
    expect(checkFile(file, source)).toHaveLength(2);
  });

  it("keeps code after quoted markers and Python floor division", () => {
    expect(
      checkFile(file, `const url = "https://host/#"; ${both}`),
    ).toHaveLength(2);
    expect(checkFile("tests/example.py", `s = '#'; ${both}`)).toHaveLength(2);
    expect(
      checkFile(file, `const script = \`s = "#"; n = 8 // 2; ${both}\`;`),
    ).toHaveLength(2);
  });
});

describe("launch limits", () => {
  it.each([
    [file, launch],
    [file, "spawn('py" + "thon3', [])"],
    [file, "spawn(`py" + "thon3`, [])"],
    ["tests/example.py", "subprocess.run(['py" + "thon3'])"],
  ])("counts a launch in %s using %s", (path, source) => {
    expect(checkFile(path, source)[0]).toContain("1 direct python3 launches");
  });

  it("defaults to zero and accepts exactly the listed count", () => {
    expect(checkFile(file, launch)[0]).toContain("startPythonWorker()");
    expect(checkFile(file, launch, limited)).toEqual([]);
    expect(checkFile(file, launch.repeat(2), limited)[0]).toContain(
      "startPythonWorker()",
    );
  });

  it("rejects stale entries for reduced counts and deleted files", () => {
    expect(checkFile(file, "", limited)[0]).toContain("Lower or remove");
    expect(checkFile(file, undefined, limited)[0]).toContain("Remove");
    expect(checkFile(file, undefined)).toEqual([]);
  });
});

it("checks only the edited test in the hook, including stale limits", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "python-tests-")));
  try {
    mkdirSync(join(root, "scripts/lib"), { recursive: true });
    copyFileSync("scripts/lib/repo.mjs", join(root, "scripts/lib/repo.mjs"));
    mkdirSync(join(root, "tests"));
    copyFileSync(script, join(root, script));
    writeFileSync(
      join(root, "scripts/python-tests.json"),
      JSON.stringify(limited),
    );
    const run = (input: string) =>
      spawnSync(process.execPath, [script, "--hook"], {
        cwd: root,
        input,
        encoding: "utf8",
      });
    const edit = (name: string) =>
      run(JSON.stringify({ tool_input: { file_path: join(root, name) } }));
    const cache = join(root, "tests/support/__pycache__");
    mkdirSync(cache, { recursive: true });
    writeFileSync(join(cache, "worker.pyc"), launch);
    const missing = spawnSync(process.execPath, [script], {
      cwd: root,
      encoding: "utf8",
    });
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain(file);
    expect(missing.stderr).toContain("Remove");
    expect(missing.stderr).not.toContain("worker.pyc");
    writeFileSync(join(root, file), launch);
    const nested = "tests/sub/new.test.ts";
    mkdirSync(join(root, "tests/sub"));
    writeFileSync(join(root, nested), launch);
    const unlisted = spawnSync(process.execPath, [script], {
      cwd: root,
      encoding: "utf8",
    });
    expect(unlisted.status).toBe(1);
    expect(unlisted.stderr).toContain(nested);
    writeFileSync(join(root, file), launch.repeat(2));
    const extra = edit(file);
    expect(extra.status).toBe(2);
    expect(extra.stderr).toContain("startPythonWorker()");
    writeFileSync(join(root, "outside.ts"), launch);
    expect(edit("outside.ts").status).toBe(0);
    expect(run("{")).toMatchObject({ status: 0 });
    writeFileSync(join(root, "tests/clean.ts"), "");
    expect(edit("tests/clean.ts").status).toBe(0);
    writeFileSync(join(root, file), "");
    const stale = edit(file);
    expect(stale.status).toBe(2);
    expect(stale.stderr).toContain("Lower or remove");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("accepts the repository test tree", () => {
  const result = spawnSync(process.execPath, [script], { encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
});
