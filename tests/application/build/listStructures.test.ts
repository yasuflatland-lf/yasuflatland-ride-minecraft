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
      expect(
        new ListStructures(
          { list: () => entries, find: () => undefined },
          { typedNames: () => [] },
        ).execute(),
      ).toEqual(entries.slice(0, 40));
    }),
  );
});

it("appends only distinct, resolvable typed names in memory order up to the limit", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 1, max: 40 }), (length) => {
      const info = (id: string) => ({
        name: structureHandle(id),
        size: { x: 1, y: 2, z: 3 },
      });
      const entries = Array.from({ length }, (_, index) => info(String(index)));
      const list = new ListStructures(
        {
          list: () => entries,
          find: (name) => (name === "gone" ? undefined : info(name)),
        },
        {
          typedNames: () => ["0", "z", "gone", "z", "a"].map(structureHandle),
        },
      );
      expect(list.execute()).toEqual(
        [...entries, info("z"), info("a")].slice(0, 40),
      );
    }),
  );
});
