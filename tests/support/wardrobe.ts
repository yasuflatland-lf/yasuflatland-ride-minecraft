import { expect } from "vitest";

export function expectFabricColor(
  rgba: Buffer,
  rgb: readonly number[],
  face: string,
) {
  const matches = [0.954, 0.983, 1.017, 1.046].some((tone) =>
    rgb
      .slice(0, 3)
      .every(
        (channel, index) =>
          Math.abs(rgba.readUInt8(index) - Math.min(255, channel * tone)) <=
          0.5,
      ),
  );
  expect(matches, `${face}: ${[...rgba]} from ${rgb}`).toBe(true);
  expect(rgba.readUInt8(3), face).toBe(255);
}
