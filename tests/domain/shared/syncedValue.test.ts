import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { SyncedValue } from "../../../src/domain/shared/syncedValue";

function sends<T>(values: readonly T[]): (T | undefined)[] {
  const synced = new SyncedValue<T>();
  return values.map((v) => synced.next(v));
}

const smallOrUndefined = fc.oneof(
  fc.integer({ min: -3, max: 3 }),
  fc.constant(undefined),
);

describe("SyncedValue (ADR 0026, 0033, 0059)", () => {
  it("returns the value on the first call", async () => {
    await fc.assert(
      fc.property(smallOrUndefined, (v) => {
        expect(new SyncedValue<number | undefined>().next(v)).toBe(v);
      }),
    );
  });

  it("sends a later value if and only if it differs from the previous one", async () => {
    await fc.assert(
      fc.property(
        fc.array(smallOrUndefined, { minLength: 1, maxLength: 40 }),
        (values) => {
          const out = sends(values);
          expect(out).toHaveLength(values.length);
          expect(out[0]).toBe(values[0]);
          for (let i = 1; i < values.length; i++) {
            expect(out[i]).toBe(
              values[i] !== values[i - 1] ? values[i] : undefined,
            );
          }
        },
      ),
    );
  });

  it("sends a repeated value only once", async () => {
    await fc.assert(
      fc.property(fc.boolean(), fc.integer({ min: 1, max: 20 }), (b, n) => {
        const values: boolean[] = Array.from({ length: n }, () => b);
        expect(sends(values)).toEqual([
          b,
          ...Array.from({ length: n - 1 }, () => undefined),
        ]);
      }),
    );
  });

  it("starts over in a fresh instance, as a vehicle rebuilt after /reload does", async () => {
    await fc.assert(
      fc.property(
        fc.array(smallOrUndefined, { minLength: 1, maxLength: 40 }),
        (values) => {
          const before = sends(values);
          const after = sends(values);
          expect(after[0]).toBe(values[0]);
          expect(after).toEqual(before);
        },
      ),
    );
  });
});

it("resends after any generated resync and otherwise sends only changes", async () => {
  await fc.assert(
    fc.property(
      fc.array(smallOrUndefined, { minLength: 1, maxLength: 80 }),
      fc.uniqueArray(fc.nat({ max: 79 })),
      (values, indices) => {
        const synced = new SyncedValue<number | undefined>();
        values.forEach((value, i) => {
          if (indices.includes(i)) synced.resync();
          expect(synced.next(value)).toBe(
            i === 0 || indices.includes(i) || value !== values[i - 1]
              ? value
              : undefined,
          );
        });
      },
    ),
  );
});

it("can start primed with any value, including undefined, and forget it", async () => {
  await fc.assert(
    fc.property(smallOrUndefined, smallOrUndefined, (v, w) => {
      fc.pre(w !== v);
      const synced = new SyncedValue<number | undefined>({ value: v });
      expect(synced.next(v)).toBeUndefined();
      synced.resync();
      expect(synced.next(v)).toBe(v);
      expect(synced.next(w)).toBe(w);
    }),
  );
});
