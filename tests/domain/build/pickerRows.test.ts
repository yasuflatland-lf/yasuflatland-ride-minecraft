import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { pickerRows } from "../../../src/domain/build/placer/pickerRows";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { structureHandle } from "../../../src/domain/build/structure/handle";

it("keeps the first catalog entries in order up to the limit regardless of volume", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 0, max: 120 }), (length) => {
      const entries = Array.from({ length }, (_, i) => ({
        name: structureHandle(`house:${length - i}`),
        size: { x: 64, y: 384, z: 64 },
      }));
      expect(
        pickerRows({ engine: entries, typed: [], resolve: () => undefined }),
      ).toEqual(entries.slice(0, BUILD_SPEC.placerListLimit));
    }),
  );
});

it("appends only distinct, resolvable typed names in memory order up to the limit", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: BUILD_SPEC.placerListLimit }),
      (length) => {
        const info = (id: string) => ({
          name: structureHandle(id),
          size: { x: 1, y: 2, z: 3 },
        });
        const entries = Array.from({ length }, (_, index) =>
          info(String(index)),
        );
        const rows = pickerRows({
          engine: entries,
          typed: ["0", "z", "gone", "z", "a"].map(structureHandle),
          resolve: (name) => (name === "gone" ? undefined : info(name)),
        });
        expect(rows).toEqual(
          [...entries, info("z"), info("a")].slice(
            0,
            BUILD_SPEC.placerListLimit,
          ),
        );
      },
    ),
  );
});

it.each([BUILD_SPEC.placerListLimit, BUILD_SPEC.placerListLimit + 1])(
  "does not resolve typed names when the catalog has %i entries",
  (length) => {
    const engine = Array.from({ length }, (_, index) => ({
      name: structureHandle(String(index)),
      size: { x: 1, y: 2, z: 3 },
    }));
    const resolve = vi.fn(() => undefined);
    expect(
      pickerRows({ engine, typed: [structureHandle("house:a")], resolve }),
    ).toEqual(engine.slice(0, BUILD_SPEC.placerListLimit));
    expect(resolve).not.toHaveBeenCalled();
  },
);

it("does not resolve a typed name that is already listed", () => {
  const entry = {
    name: structureHandle("house:a"),
    size: { x: 1, y: 2, z: 3 },
  };
  const resolve = vi.fn(() => undefined);
  expect(pickerRows({ engine: [entry], typed: [entry.name], resolve })).toEqual(
    [entry],
  );
  expect(resolve).not.toHaveBeenCalled();
});
