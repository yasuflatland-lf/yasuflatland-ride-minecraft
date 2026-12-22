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

it("restores rounded, bounded progress and defaults to open from halfway", async () => {
  await fc.assert(
    fc.property(
      durations,
      savedValues,
      fc.boolean(),
      (steps, saved, target) => {
        const step =
          typeof saved === "number"
            ? Math.max(0, Math.min(steps, Math.round(saved * steps)))
            : 0;
        const swing = Swing.restore(steps, saved);
        expect(swing.progress).toBe(step / steps);
        expect(swing.isOpen).toBe(2 * step >= steps);
        expect(swing.shown).toBe(swing.progress > 0);
        const explicit = Swing.restore(steps, saved, target);
        expect(explicit.progress).toBe(swing.progress);
        expect(explicit.isOpen).toBe(target);
      },
    ),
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
