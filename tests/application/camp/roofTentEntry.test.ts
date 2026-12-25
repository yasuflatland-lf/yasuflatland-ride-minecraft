import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { EnterRoofTent } from "../../../src/application/camp/enterRoofTent";
import { LeaveRoofTent } from "../../../src/application/camp/leaveRoofTent";
import { OpenRoofTentMenu } from "../../../src/application/camp/openRoofTentMenu";
import { RoofTentEntry } from "../../../src/application/camp/roofTentEntry";
import { WatchRoofTentOccupants } from "../../../src/application/camp/watchRoofTentOccupants";
import { asRoofTentId } from "../../../src/domain/camp/ids";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { FakeRoofTentOccupantWorld } from "./fakeRoofTentOccupantWorld";

const playerId = asPlayerId("p"),
  tentId = asRoofTentId("t");
const press = {
  playerId,
  tentId,
  sneaking: true,
  inReach: true,
  fromFoot: false,
  atFoot: false,
};

function setup() {
  const world = new FakeRoofTentOccupantWorld();
  const players = {
    isOnline: () => true,
    isSneaking: () => true,
    showHint: vi.fn(),
  };
  const enter = new EnterRoofTent(world);
  const watch = new WatchRoofTentOccupants(
    world,
    new LeaveRoofTent(world),
    players,
    () => [],
  );
  const menu = new OpenRoofTentMenu(world, { show: vi.fn() }, players, vi.fn());
  const entry = new RoofTentEntry(enter, watch, menu, world, players);
  return {
    entry,
    world,
    players,
    execute: vi.spyOn(enter, "execute"),
    track: vi.spyOn(watch, "track"),
    after: vi.spyOn(menu, "afterEntry"),
    tap: vi.spyOn(menu, "onTap"),
  };
}

it("shares each player's tick claim across deferred presses and proximity polls", async () => {
  const action = fc.record({
    player: fc.constantFrom(playerId, asPlayerId("q")),
    poll: fc.boolean(),
    advance: fc.boolean(),
    sneaking: fc.boolean(),
    riding: fc.boolean(),
    fromFoot: fc.boolean(),
  });
  await fc.assert(
    fc.property(fc.array(action, { minLength: 20 }), (actions) => {
      const { entry, execute } = setup();
      // Refusals leave the foot armed, so only the tick claim prevents duplicates.
      execute.mockReturnValue(false);
      let tick = 0;
      const first = {
        player: playerId,
        poll: false,
        advance: false,
        sneaking: true,
        riding: false,
        fromFoot: false,
      };
      for (const step of [
        first,
        { ...first, poll: true },
        { ...first, poll: true, advance: true },
        first,
        ...actions,
      ]) {
        if (step.advance) {
          tick++;
          execute.mockClear();
        }
        const { player, sneaking, riding, fromFoot } = step;
        if (step.poll)
          entry.pollFoot({
            playerId: player,
            tentsAtFoot: [tentId],
            sneaking,
            riding,
            seesHint: true,
            tick,
          });
        else if (entry.claimPress(player, tick))
          entry.press({
            ...press,
            playerId: player,
            sneaking,
            fromFoot,
            atFoot: true,
          });
        const calls = execute.mock.calls.map(([cmd]) => cmd.playerId);
        expect(new Set(calls).size).toBe(calls.length);
        if (step === first) expect(calls).toContain(playerId);
      }
    }),
  );
});

it("tracks an entry before scheduling the menu and disarms the foot", () => {
  const { entry, execute, track, after, world } = setup();
  entry.press(press);
  expect(track).toHaveBeenCalledExactlyOnceWith(playerId, tentId);
  expect(track).toHaveBeenCalledBefore(after);
  expect(after).toHaveBeenCalledWith(playerId, tentId);
  world.occupants.clear();
  entry.pollFoot({
    playerId,
    tentsAtFoot: [tentId],
    sneaking: true,
    riding: false,
    seesHint: false,
    tick: 1,
  });
  expect(execute).toHaveBeenCalledOnce();
});

it("tracks an occupant tap before opening the menu even beyond reach", () => {
  const { entry, world, track, tap, execute } = setup();
  world.occupants.set(tentId, playerId);
  entry.press({ ...press, inReach: false });
  expect(track).toHaveBeenCalledBefore(tap);
  expect(tap).toHaveBeenCalledWith(playerId, tentId);
  expect(execute).not.toHaveBeenCalled();
});

it("hints to a standing player", () => {
  const { entry, players, execute } = setup();
  entry.press({ ...press, sneaking: false });
  expect(players.showHint).toHaveBeenCalledExactlyOnceWith(playerId, "sneak");
  expect(execute).not.toHaveBeenCalled();
});

it("ignores a press beyond reach", () => {
  const { entry, players, execute, tap } = setup();
  entry.press({ ...press, inReach: false });
  expect(players.showHint).not.toHaveBeenCalled();
  expect(execute).not.toHaveBeenCalled();
  expect(tap).not.toHaveBeenCalled();
});
