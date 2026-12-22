import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("ships a small announcement marker with an unnamed NBT root compound", () => {
  const marker = readFileSync(
    "packs/yasu_ride_test_bp/structures/yasu_ride_test/announce_marker.mcstructure",
  );
  expect(marker.length).toBeLessThanOrEqual(1024);
  expect([...marker.subarray(0, 3)]).toEqual([0x0a, 0x00, 0x00]);
});
