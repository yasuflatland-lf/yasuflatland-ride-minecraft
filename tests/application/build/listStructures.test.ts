import * as fc from "fast-check";
import { expect, it } from "vitest";
import { ListStructures } from "../../../src/application/build/listStructures";
import { structureHandle } from "../../../src/domain/build/structure/handle";

it("keeps the first 40 catalog entries in order regardless of volume", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 0, max: 120 }), (length) => {
      const entries = Array.from({ length }, (_, i) => ({
        name: structureHandle(`house:${length - i}`),
        size: { x: 64, y: 384, z: 64 },
      }));
      expect(new ListStructures({ list: () => entries }).execute()).toEqual(
        entries.slice(0, 40),
      );
    }),
  );
});
