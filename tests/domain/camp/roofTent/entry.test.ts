import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  disarm,
  NEW_FOOT_WATCH,
  pollFoot,
  pressOutcome,
} from "../../../../src/domain/camp/roofTent/entry";
import { ROOF_TENT_SPEC } from "../../../../src/domain/camp/spec";

it("routes all 32 press combinations", () => {
  const flags = [false, true];
  const counts = { enter: 0, menu: 0, sneakHint: 0, ignore: 0 };
  for (const fromFoot of flags)
    for (const isOccupant of flags)
      for (const sneaking of flags)
        for (const atFoot of flags)
          for (const inReach of flags) {
            const outcome = pressOutcome({
              fromFoot,
              isOccupant,
              sneaking,
              atFoot,
              inReach,
            });
            counts[outcome]++;
            if (outcome === "enter") {
              expect(sneaking).toBe(true);
              expect(fromFoot ? atFoot : inReach).toBe(true);
            }
            if (fromFoot) expect(["enter", "ignore"]).toContain(outcome);
            else if (isOccupant) expect(outcome).toBe("menu");
            else if (!inReach) expect(outcome).toBe("ignore");
          }
  expect(counts).toEqual({ enter: 6, menu: 8, sneakHint: 2, ignore: 16 });
});

const free = {
  atAnyFoot: true,
  freeTentAtFoot: true,
  riding: false,
  seesHint: true,
};
const standing = { ...free, sneaking: false };
const sneak = { ...free, sneaking: true };
const sighting = fc.oneof(
  fc.constant(standing),
  fc.constant(sneak),
  fc
    .record({
      sneaking: fc.boolean(),
      riding: fc.boolean(),
      atAnyFoot: fc.boolean(),
      seesHint: fc.boolean(),
      freeTentAtFoot: fc.boolean(),
    })
    .filter((s) => s.atAnyFoot || !s.freeTentAtFoot),
);

it("spaces hints and blocks repeat entry until release or departure", async () => {
  await fc.assert(
    fc.property(
      fc.array(fc.tuple(sighting, fc.nat(25), fc.boolean())),
      (steps) => {
        let watch = NEW_FOOT_WATCH;
        let tick = 0;
        let lastHint: number | undefined;
        let blocked = false;
        function see(seen: typeof sneak, elapsed: number, entered = false) {
          tick += elapsed;
          if (entered) {
            watch = disarm(watch);
            blocked = true;
          }
          const result = pollFoot(watch, { ...seen, tick });
          if (result.effect === "enter") {
            expect(
              blocked || watch.disarmed || seen.riding || !seen.sneaking,
            ).toBe(false);
            expect(seen.freeTentAtFoot).toBe(true);
          }
          if (result.effect === "sneakHint") {
            expect(seen.riding || seen.sneaking || !seen.seesHint).toBe(false);
            if (lastHint !== undefined)
              expect(tick - lastHint).toBeGreaterThanOrEqual(
                ROOF_TENT_SPEC.entryHintTicks,
              );
            lastHint = tick;
          }
          if (!seen.sneaking || !seen.atAnyFoot) blocked = false;
          watch = result.watch;
          return result.effect;
        }
        expect(see(standing, 0)).toBe("sneakHint");
        expect(see(sneak, 1)).toBe("enter");
        expect(see(sneak, 1, true)).toBe("none");
        expect(see(standing, ROOF_TENT_SPEC.entryHintTicks - 2)).toBe(
          "sneakHint",
        );
        expect(see(sneak, 1)).toBe("enter");
        for (const [seen, elapsed, entered] of steps)
          see(seen, elapsed, entered);
      },
    ),
  );
});
