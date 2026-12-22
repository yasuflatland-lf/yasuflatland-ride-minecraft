import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

function dependencies(path: string): [string, string][] {
  const manifest = JSON.parse(
    readFileSync(new URL(path, import.meta.url), "utf8"),
  );
  return [
    ...Object.entries<string>(manifest.dependencies ?? {}),
    ...Object.entries<string>(manifest.devDependencies ?? {}),
  ];
}

test("page libraries stay out of the add-on", () => {
  const names = dependencies("../../package.json").map(([name]) => name);
  for (const name of ["next", "react", "react-dom", "zod", "fflate"]) {
    expect(names).not.toContain(name);
  }
});

test("the page pins every dependency to an exact version", () => {
  for (const [name, version] of dependencies("../package.json")) {
    expect(version, name).toMatch(/^\d+\.\d+\.\d+$/);
  }
});

test("site/lib contains no JSX or TSX files", () => {
  const files = readdirSync(new URL("../lib/", import.meta.url), {
    encoding: "utf8",
    recursive: true,
  });
  expect(files.filter((file) => /\.[jt]sx$/i.test(file))).toEqual([]);
});
