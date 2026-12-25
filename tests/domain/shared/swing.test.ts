import * as fc from "fast-check";
import { expect, it } from "vitest";
import { Swing } from "../../../src/domain/shared/swing";
import { ticks } from "../../../src/domain/shared/ticks";

const durations = fc.integer({ min: 1, max: 40 }).map(ticks);
const savedValues = fc.oneof(
  fc.double({ noNaN: true, noDefaultInfinity: true }),
  fc.integer({ min: 0, max: 1000 }).map((n) => n / 1000),
  fc.constant(0.5),
  fc.anything().filter((value) => typeof value !== "number"),
);

const restoreDurations = fc.integer({ min: 1, max: 200 }).map(ticks);
const nearProgress = fc.oneof(
  fc.double({ min: 0, max: 1, noNaN: true }),
  fc.double({ min: -0.01, max: 1.01, noNaN: true }),
  fc.constant(0.5),
);
const nonNumbers = fc.oneof(
  fc.string(),
  fc.boolean(),
  fc.constant(undefined),
  fc.constant(null),
  fc.object(),
);
const nonFinite = fc.constantFrom(NaN, Infinity, -Infinity);
const restoreValues = fc.oneof(
  fc.double(),
  nearProgress,
  fc.integer(),
  nonNumbers,
  nonFinite,
);

it("restores finite progress on a swing step and shows only positive progress", async () => {
  await fc.assert(
    fc.property(restoreDurations, restoreValues, (steps, saved) => {
      const swing = Swing.restore(steps, saved);
      const progress = swing.progress;
      expect(Number.isFinite(progress)).toBe(true);
      expect(progress).toBeGreaterThanOrEqual(0);
      expect(progress).toBeLessThanOrEqual(1);
      const step = progress * steps;
      expect(Math.abs(Math.round(step) - step)).toBeLessThanOrEqual(1e-9);
      expect(swing.shown).toBe(progress > 0);
    }),
    { examples: [[ticks(1), NaN]] },
  );
});

it("restores non-finite numbers and non-numbers closed", async () => {
  await fc.assert(
    fc.property(
      restoreDurations,
      fc.oneof(nonFinite, nonNumbers),
      (steps, saved) => {
        const swing = Swing.restore(steps, saved);
        expect(swing.progress).toBe(0);
        expect(swing.shown).toBe(false);
        expect(swing.isOpen).toBe(false);
      },
    ),
    {
      examples: [
        [ticks(1), Infinity],
        [ticks(1), NaN],
      ],
    },
  );
});

it("round-trips saved progress at every step", async () => {
  await fc.assert(
    fc.property(restoreDurations, (steps) => {
      for (let k = 0; k <= steps; k++) {
        const saved = k / steps;
        expect(Swing.restore(steps, saved).progress).toBe(saved);
      }
    }),
  );
});

it("saturates at both ends and never loses progress as a finite saved value increases", async () => {
  const finite = fc.oneof(
    fc.double({ noNaN: true, noDefaultInfinity: true }),
    nearProgress,
  );
  await fc.assert(
    fc.property(restoreDurations, finite, finite, (steps, a, b) => {
      const lower = Math.min(a, b);
      const upper = Math.max(a, b);
      const first = Swing.restore(steps, lower).progress;
      const second = Swing.restore(steps, upper).progress;
      if (lower <= 0) expect(first).toBe(0);
      if (upper >= 1) expect(second).toBe(1);
      expect(first).toBeLessThanOrEqual(second);
    }),
  );
});

it("defaults to open from halfway and honors an explicit target", async () => {
  await fc.assert(
    fc.property(
      restoreDurations,
      restoreValues,
      fc.boolean(),
      (steps, saved, target) => {
        const swing = Swing.restore(steps, saved);
        expect(swing.isOpen).toBe(swing.progress >= 0.5);
        const explicit = Swing.restore(steps, saved, target);
        expect(explicit.progress).toBe(swing.progress);
        expect(explicit.isOpen).toBe(target);
      },
    ),
    {
      examples: [
        [ticks(2), 0.5, false],
        [ticks(2), NaN, true],
      ],
    },
  );
});

it("reaches the restored target within one swing with finite progress throughout", async () => {
  await fc.assert(
    fc.property(
      restoreDurations,
      restoreValues,
      fc.option(fc.boolean(), { nil: undefined }),
      (steps, saved, target) => {
        const swing = Swing.restore(steps, saved, target);
        for (let tick = 0; tick < steps; tick++) {
          expect(Number.isFinite(swing.advance())).toBe(true);
        }
        expect(swing.progress).toBe(swing.isOpen ? 1 : 0);
      },
    ),
    { examples: [[ticks(2), NaN, true]] },
  );
});

it("moves one step per tick until it stays at the target", async () => {
  await fc.assert(
    fc.property(
      durations,
      savedValues,
      fc.boolean(),
      (steps, saved, target) => {
        const swing = Swing.restore(steps, saved, target);
        const start = Math.round(swing.progress * steps);
        for (let tick = 1; tick <= steps + 2; tick++) {
          const expected = target
            ? Math.min(steps, start + tick)
            : Math.max(0, start - tick);
          expect(swing.advance()).toBe(expected / steps);
          expect(swing.progress).toBe(expected / steps);
          expect(swing.shown).toBe(swing.progress > 0);
        }
      },
    ),
  );
});

it("measures the window from the last admitted tap without flipping (ADR 0105)", async () => {
  await fc.assert(
    fc.property(durations, fc.array(fc.nat(40)), (steps, gaps) => {
      const swing = Swing.restore(steps, 0);
      let tick = 0;
      let last = Number.NEGATIVE_INFINITY;
      for (const gap of [0, steps - 1, 1, ...gaps]) {
        tick += gap;
        const admitted = tick - last >= steps;
        expect(swing.withinWindow(tick)).toBe(!admitted);
        expect(swing.tap(tick)).toBe(admitted);
        expect(swing.isOpen).toBe(false);
        if (admitted) last = tick;
      }
    }),
  );
});

it("shuts immediately without changing the tap window", async () => {
  await fc.assert(
    fc.property(durations, savedValues, fc.integer(), (steps, saved, tick) => {
      const swing = Swing.restore(steps, saved, true);
      swing.tap(tick);
      const probes = [tick, tick + steps - 1, tick + steps];
      const before = probes.map((t) => swing.withinWindow(t));
      swing.shut();
      expect(swing.progress).toBe(0);
      expect(swing.isOpen).toBe(false);
      expect(swing.shown).toBe(false);
      expect(probes.map((t) => swing.withinWindow(t))).toEqual(before);
    }),
  );
});
