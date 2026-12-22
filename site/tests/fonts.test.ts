import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("the bundled fonts are WOFF2 files", () => {
  for (const name of ["d-din.woff2", "d-din-bold.woff2"]) {
    const file = readFileSync(
      new URL(`../public/fonts/${name}`, import.meta.url),
    );
    expect(file.subarray(0, 4).toString("ascii"), name).toBe("wOF2");
  }
});

test("the bundled fonts include their license", () => {
  expect(
    existsSync(new URL("../public/fonts/LICENSE.txt", import.meta.url)),
  ).toBe(true);
});
