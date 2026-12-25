import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  parseWarpRegistryChunkKey,
  WARP_REGISTRY_COUNT,
  warpRegistryChunkKey,
} from "../../../src/infrastructure/warp/identifiers";

it("round trips non-negative safe chunk indices in both banks", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER }),
      (index) => {
        for (const bank of [0, 1] as const) {
          expect(
            parseWarpRegistryChunkKey(warpRegistryChunkKey(bank, index)),
          ).toEqual({ bank, index });
        }
      },
    ),
  );
});

it("rejects the count and malformed chunk keys", () => {
  expect(parseWarpRegistryChunkKey(WARP_REGISTRY_COUNT)).toBeUndefined();
  for (const suffix of [
    "0:01",
    "0:-1",
    "0:+1",
    "0:1.5",
    "2:0",
    "1:0:x",
    "1:0\n",
    "01:0",
    "0:",
  ]) {
    expect(
      parseWarpRegistryChunkKey(`yasu_build:warp_registry:${suffix}`),
    ).toBeUndefined();
  }
  expect(parseWarpRegistryChunkKey("other:warp_registry:0:1")).toBeUndefined();
});
