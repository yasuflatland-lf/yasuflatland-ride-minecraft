import { readFileSync } from "node:fs";
import { expect } from "vitest";

export function readGrayscaleTga(path: string) {
  const file = readFileSync(path);
  expect([...file.subarray(0, 3)]).toEqual([0, 0, 2]);
  const width = file.readUInt16LE(12);
  const height = file.readUInt16LE(14);
  // With top-left origin the rows line up directly with the PNG and model UVs.
  expect([...file.subarray(16, 18)]).toEqual([32, 0x28]);
  const pixels = file.subarray(18);
  expect(pixels.length).toBe(width * height * 4);
  expect(
    pixels.every((value, i) => i % 4 >= 2 || value === pixels[i + 1]),
  ).toBe(true);
  return { width, height, pixels };
}
