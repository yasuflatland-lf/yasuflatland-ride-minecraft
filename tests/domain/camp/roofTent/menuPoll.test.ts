import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  afterMenu,
  FIRST_MENU_POLL,
  type MenuResult,
  pollMenu,
  reopensOnItemUse,
} from "../../../../src/domain/camp/roofTent/menuPoll";
import { ROOF_TENT_SPEC } from "../../../../src/domain/camp/spec";

const { maxSeatingPolls, maxMenuAttempts } = ROOF_TENT_SPEC;
const observation = fc.record({
  seated: fc.constantFrom(true, false, undefined),
  result: fc.constantFrom<MenuResult>(
    "answered",
    "dismissed",
    "busy",
    "unavailable",
  ),
});

it("bounds seating and busy retries and hints only on dismissal, unavailability or exhaustion", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 0, max: maxSeatingPolls }),
      fc.integer({ min: 0, max: maxMenuAttempts }),
      fc.array(observation, {
        minLength: maxSeatingPolls,
        maxLength: maxSeatingPolls,
      }),
      (delay, busy, sequence) => {
        let state = FIRST_MENU_POLL;
        let attempts = 0;
        let polls = 0;
        for (const sample of sequence) {
          // Vary both prefixes so even long waits and busy streaks reach the limits.
          const waiting = polls < delay;
          const retrying = !waiting && attempts < busy;
          const seated = waiting ? false : retrying || sample.seated;
          const result = retrying ? "busy" : sample.result;
          polls++;
          let step = pollMenu(state, seated);
          if (seated === true) {
            attempts++;
            expect(attempts).toBeLessThanOrEqual(maxMenuAttempts);
            expect(step).toEqual({ kind: "open", poll: { polls, attempts } });
            if (step.kind !== "open")
              throw new Error("Expected a form attempt");
            step = afterMenu(step.poll, result);
            if (result !== "busy") {
              expect(step).toEqual({
                kind: "finish",
                hint: result !== "answered",
              });
              return;
            }
          } else if (attempts > 0) {
            expect(step).toEqual({ kind: "finish", hint: false });
            return;
          }
          if (polls === maxSeatingPolls || attempts === maxMenuAttempts) {
            expect(step).toEqual({ kind: "finish", hint: true });
            return;
          }
          expect(step).toEqual({ kind: "wait", poll: { polls, attempts } });
          if (step.kind !== "wait") throw new Error("Expected another poll");
          state = step.poll;
        }
        throw new Error("Polling exceeded the seating limit");
      },
    ),
  );
});

it("reopens only for a seated rider using an item without its own form", () => {
  for (const seated of [true, false, undefined]) {
    for (const itemOpensOwnForm of [true, false]) {
      expect(reopensOnItemUse({ seated, itemOpensOwnForm })).toBe(
        seated === true && !itemOpensOwnForm,
      );
    }
  }
});
