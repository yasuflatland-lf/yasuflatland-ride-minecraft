import { vi } from "vitest";
import { EnterRoofTent } from "../../../src/application/camp/enterRoofTent";
import { LeaveRoofTent } from "../../../src/application/camp/leaveRoofTent";
import { OpenRoofTentMenu } from "../../../src/application/camp/openRoofTentMenu";
import type { RoofTentMenuForm } from "../../../src/application/camp/ports/roofTentMenuForm";
import type { RoofTentPlayers } from "../../../src/application/camp/ports/roofTentPlayers";
import { RoofTentEntry } from "../../../src/application/camp/roofTentEntry";
import { RoofTentMenu } from "../../../src/application/camp/roofTentMenu";
import type { SleepInRoofTent } from "../../../src/application/camp/sleepInRoofTent";
import { WatchRoofTentOccupants } from "../../../src/application/camp/watchRoofTentOccupants";
import type { RunLater } from "../../../src/application/shared/ports/runLater";
import type { RoofTentId } from "../../../src/domain/camp/ids";
import type { MenuResult } from "../../../src/domain/camp/roofTent/menuPoll";
import type { PlayerId } from "../../../src/domain/shared/ids";
import { createExclusiveGuard } from "../../../src/infrastructure/shared/forms/exclusiveForm";
import { FakeRoofTentOccupantWorld } from "./fakeRoofTentOccupantWorld";

type Answer = { result: MenuResult; choice?: "sleep" | "exit" };
export function roofTentHarness(setup: {
  tents: readonly RoofTentId[];
  players: readonly PlayerId[];
}) {
  const world = new FakeRoofTentOccupantWorld();
  const loaded = new Set(setup.tents);
  // Saved records survive unloading but are unavailable until the tent returns.
  world.occupantOf = (id) =>
    setup.tents.includes(id) && !loaded.has(id)
      ? undefined
      : world.occupants.get(id);
  function setLoaded(id: RoofTentId, on: boolean) {
    if (on) {
      loaded.add(id);
    } else {
      loaded.delete(id);
    }
  }
  const flags = new Map(
    setup.players.map((id) => [id, { online: true, sneaking: true }]),
  );
  function state(id: PlayerId) {
    const state = flags.get(id);
    if (!state) throw new Error(`Unknown player ${id}`);
    return state;
  }
  const players = {
    isOnline: (id: PlayerId) => flags.get(id)?.online === true,
    isSneaking: (id: PlayerId) => flags.get(id)?.sneaking === true,
    showHint: vi.fn<RoofTentPlayers["showHint"]>(),
  };
  const enter = new EnterRoofTent(world);
  const leave = new LeaveRoofTent(world);
  const watch = new WatchRoofTentOccupants(world, leave, players, () => [
    ...loaded,
  ]);
  const sleep = { execute: vi.fn() };
  const choices = new RoofTentMenu(
    world,
    sleep as unknown as SleepInRoofTent,
    leave,
  );
  const exclusive = createExclusiveGuard("Roof tent test");
  const open = new Map<PlayerId, number>();
  const pending: {
    index: number;
    player: PlayerId;
    tent: RoofTentId;
    resolve: (answer: Answer) => void;
  }[] = [];
  const answers: Answer[] = [];
  const show = vi.fn<RoofTentMenuForm["show"]>(
    async (player, tent): Promise<MenuResult> => {
      let result: MenuResult = "unavailable";
      const handle = { id: player, isValid: players.isOnline(player) };
      await exclusive(
        handle as unknown as Parameters<typeof exclusive>[0],
        async () => {
          open.set(player, (open.get(player) ?? 0) + 1);
          const answer =
            answers.shift() ??
            (await new Promise<Answer>((resolve) =>
              pending.push({
                index: show.mock.calls.length - 1,
                player,
                tent,
                resolve,
              }),
            ));
          open.set(player, (open.get(player) ?? 0) - 1);
          if (!players.isOnline(player)) return;
          result = answer.result;
          if (answer.result === "answered" && answer.choice)
            choices.choose({ playerId: player, tentId: tent }, answer.choice);
        },
      );
      return result;
    },
  );
  let now = 0;
  const queue: { due: number; run: () => void }[] = [];
  const later: RunLater = (delay, run) => queue.push({ due: now + delay, run });
  const menu = new OpenRoofTentMenu(world, { show }, players, later);
  const entry = new RoofTentEntry(enter, watch, menu, world, players);
  // A scheduled callback can wait on a form until a later command answers it.
  async function advance(ticks: number) {
    for (let i = 0; i < ticks; i++) {
      now++;
      while (queue[0] && queue[0].due <= now) {
        const waiting = pending.length;
        const completion = queue.shift()?.run();
        if (pending.length === waiting) await completion;
      }
    }
  }
  async function tick() {
    await advance(1);
    watch.tick();
  }
  return {
    world,
    setLoaded,
    loaded,
    flags: state,
    players,
    enter,
    leave,
    watch,
    menu,
    choices,
    entry,
    sleep,
    show,
    open,
    pending,
    answers,
    queue,
    advance,
    tick,
    get now() {
      return now;
    },
  };
}
