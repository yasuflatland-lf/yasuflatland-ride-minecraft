import * as fc from "fast-check";
import { assert, expect, test, vi } from "vitest";
import { parsePackName } from "../../lib/domain/packName";
import {
  formatPackVersion,
  type PackVersion,
  packFileName,
  packVersionAt,
} from "../../lib/domain/packVersion";

const firstDate = new Date("2026-12-22T15:30:45Z");
const minDate = new Date("0000-01-01T00:00:00Z");
const maxDate = new Date("+065535-12-31T23:59:59.999Z");
const dates = fc.date({ min: minDate, max: maxDate, noInvalidDate: true });
const dateSpan = maxDate.getTime() - minDate.getTime();

function compareVersions(left: PackVersion, right: PackVersion): number {
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

test("pack versions use UTC dates and two-second intervals", () => {
  vi.stubEnv("TZ", "Asia/Tokyo");
  try {
    expect(packVersionAt(firstDate)).toEqual([2026, 1222, 27922]);
    expect(packVersionAt(new Date("2027-01-05T00:05:09Z"))).toEqual([
      2027, 105, 154,
    ]);
    expect(packVersionAt(new Date("2026-12-31T15:30:45Z"))).toEqual([
      2026, 1231, 27922,
    ]);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("versions strictly increase for dates at least two seconds apart", async () => {
  await fc.assert(
    fc.property(
      dates,
      fc.oneof(fc.constant(2000), fc.integer({ min: 2000, max: dateSpan })),
      (date, delay) => {
        const later = new Date(date.getTime() + delay);
        fc.pre(later <= maxDate);
        expect(
          compareVersions(packVersionAt(later), packVersionAt(date)),
        ).toBeGreaterThan(0);
      },
    ),
  );
});

test("later dates never decrease the version", async () => {
  await fc.assert(
    fc.property(
      dates,
      fc.oneof(
        fc.integer({ min: 1, max: 2000 }),
        fc.integer({ min: 1, max: dateSpan }),
      ),
      (date, delay) => {
        const later = new Date(date.getTime() + delay);
        fc.pre(later <= maxDate);
        expect(
          compareVersions(packVersionAt(later), packVersionAt(date)),
        ).toBeGreaterThanOrEqual(0);
      },
    ),
  );
});

test("every version component fits the unsigned 16-bit engine limit", async () => {
  await fc.assert(
    fc.property(dates, (date) => {
      for (const component of packVersionAt(date)) {
        expect(Number.isInteger(component)).toBe(true);
        expect(component).toBeGreaterThanOrEqual(0);
        expect(component).toBeLessThanOrEqual(65535);
      }
    }),
  );
});

test("versions are formatted without padding", () => {
  expect(formatPackVersion(packVersionAt(firstDate))).toBe("2026.1222.27922");
  expect(formatPackVersion([2027, 105, 154])).toBe("2027.105.154");
});

test("the download file name includes the pack name and version", () => {
  const pack = parsePackName("house_pack");
  assert(pack.ok);
  expect(packFileName(pack.value, packVersionAt(firstDate))).toBe(
    "house_pack-2026.1222.27922.mcpack",
  );
});
