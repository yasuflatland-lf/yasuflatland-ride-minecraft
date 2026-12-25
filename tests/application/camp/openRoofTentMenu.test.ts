import * as fc from "fast-check";
import { expect, it } from "vitest";
import { asRoofTentId } from "../../../src/domain/camp/ids";
import type { MenuResult } from "../../../src/domain/camp/roofTent/menuPoll";
import { ROOF_TENT_SPEC } from "../../../src/domain/camp/spec";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { roofTentHarness } from "./roofTentHarness";

const player = asPlayerId("p"),
  tent = asRoofTentId("t");
const { menuPollTicks, maxMenuAttempts, maxSeatingPolls } = ROOF_TENT_SPEC;
const seat = fc.constantFrom(true, false, undefined);
const result = fc.constantFrom<MenuResult>(
  "busy",
  "answered",
  "dismissed",
  "unavailable",
);

function setup() {
  const h = roofTentHarness({ players: [player], tents: [tent] });
  h.world.occupants.set(tent, player);
  return { ...h, showHint: h.players.showHint };
}

async function runEntry(
  script: (boolean | undefined)[],
  results: MenuResult[],
  fallback: boolean | undefined,
) {
  const { menu, queue, world, show, showHint, answers, advance } = setup();
  world.isSeated.mockImplementation(() =>
    script.length ? script.shift() : fallback,
  );
  for (let i = 0; i <= maxMenuAttempts; i++)
    answers.push({ result: results.shift() ?? "busy" });
  menu.afterEntry(player, tent);
  expect(queue).toHaveLength(1);
  expect(world.isSeated).not.toHaveBeenCalled();
  let polls = 0;
  while (queue.length) {
    expect(++polls).toBeLessThanOrEqual(maxSeatingPolls);
    expect(queue[0]?.due).toBe(menuPollTicks * polls);
    await advance(menuPollTicks);
  }
  expect(world.isSeated).toHaveBeenCalledTimes(polls);
  expect(show.mock.calls.length).toBeLessThanOrEqual(maxMenuAttempts);
  expect(showHint.mock.calls.length).toBeLessThanOrEqual(1);
  if (showHint.mock.calls.length)
    expect(showHint).toHaveBeenCalledWith(player, "seated");
  return {
    polls,
    forms: show.mock.calls.length,
    hints: showHint.mock.calls.length,
  };
}

it("bounds polls, forms and seated hints per entry", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(seat, { maxLength: maxSeatingPolls, size: "max" }),
      fc.array(result, { maxLength: maxMenuAttempts, size: "max" }),
      seat,
      async (seats, answers, fallback) => {
        await runEntry(seats.slice(), answers.slice(), fallback);
      },
    ),
  );
});

it("reaches both retry limits and hints once on exhaustion", async () => {
  expect(await runEntry([], [], true)).toEqual({
    polls: maxMenuAttempts,
    forms: maxMenuAttempts,
    hints: 1,
  });
  expect(await runEntry([], [], false)).toEqual({
    polls: maxSeatingPolls,
    forms: 0,
    hints: 1,
  });
});

it("opens the item-use menu only for a seated occupant of the matching tent", () => {
  fc.assert(
    fc.property(fc.boolean(), seat, (occupant, seated) => {
      const { world, menu, show } = setup();
      world.occupants.set(tent, asPlayerId("other"));
      const ownTent = asRoofTentId("own");
      if (occupant) world.occupants.set(ownTent, player);
      world.isSeated.mockReturnValue(seated);
      menu.onItemUse(player, false);
      if (occupant)
        expect(world.isSeated).toHaveBeenCalledExactlyOnceWith(player, ownTent);
      else expect(world.isSeated).not.toHaveBeenCalled();
      if (occupant && seated)
        expect(show).toHaveBeenCalledExactlyOnceWith(player, ownTent);
      else expect(show).not.toHaveBeenCalled();
    }),
  );
});

it("supersedes a pending poll even on re-entry to the same tent", async () => {
  await fc.assert(
    fc.asyncProperty(seat, result, async (seated, answer) => {
      const { menu, queue, world, show, showHint, answers } = setup();
      world.isSeated.mockReturnValue(seated);
      answers.push({ result: answer });
      menu.afterEntry(player, tent);
      menu.afterEntry(player, tent);
      expect(queue).toHaveLength(2);
      expect(queue[0]?.due).toBe(menuPollTicks);
      await queue.shift()?.run();
      expect(world.isSeated).not.toHaveBeenCalled();
      expect(show).not.toHaveBeenCalled();
      expect(showHint).not.toHaveBeenCalled();
      expect(queue).toHaveLength(1);
      expect(queue[0]?.due).toBe(menuPollTicks);
      await queue.shift()?.run();
      expect(world.isSeated).toHaveBeenCalledExactlyOnceWith(player, tent);
    }),
  );
});

it("leaves the menu closed for an item with its own form", async () => {
  await fc.assert(
    fc.property(
      seat,
      fc.constantFrom(player, asPlayerId("other"), undefined),
      (seated, occupant) => {
        const { world, menu, show } = setup();
        world.setOccupant(tent, occupant);
        world.isSeated.mockReturnValue(seated);
        menu.onItemUse(player, true);
        expect(show).not.toHaveBeenCalled();
      },
    ),
  );
});

it("reopens for a seated occupant using an ordinary item", () => {
  const { menu, show } = setup();
  menu.onItemUse(player, false);
  expect(show).toHaveBeenCalledExactlyOnceWith(player, tent);
});
