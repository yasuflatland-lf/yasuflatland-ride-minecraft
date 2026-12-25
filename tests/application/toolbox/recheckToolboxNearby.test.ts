import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { RecheckToolboxNearby } from "../../../src/application/toolbox/recheckToolboxNearby";
import { SyncToolbox } from "../../../src/application/toolbox/syncToolbox";
import { asPlayerId, type PlayerId } from "../../../src/domain/shared/ids";
import { TOOLBOX_SPEC } from "../../../src/domain/toolbox/spec";
import type { ToolItemId } from "../../../src/domain/toolbox/stock";
import type { PlayMode } from "../../../src/domain/toolbox/sync";

const toolbox = "ride:toolbox" as ToolItemId;
type Player = { mode: PlayMode; carried: boolean; full: boolean; x: number };
const player: fc.Arbitrary<Player> = fc.record({
  mode: fc.constantFrom<PlayMode>(
    "survival",
    "adventure",
    "creative",
    "spectator",
  ),
  carried: fc.boolean(),
  full: fc.boolean(),
  x: fc.integer({ min: -6, max: 6 }),
});

function joinAndPickUp(others: Player[], pickerIndex: number) {
  const first: Player = { mode: "survival", carried: false, full: true, x: 0 };
  const people = [first, ...others];
  const ids = people.map((_, index) => asPlayerId(String(index)));
  const byId = (id: PlayerId) => {
    const person = people[Number(id)];
    if (!person) throw new Error("Unknown player");
    return person;
  };
  const drops: number[] = [];
  const players = {
    modeOf: (id: PlayerId) => byId(id).mode,
    near: (id: PlayerId, radius: number) =>
      ids.filter(
        (other) =>
          other !== id && Math.abs(byId(other).x - byId(id).x) <= radius,
      ),
  };
  const sync = new SyncToolbox(
    players,
    {
      stacks: (id) =>
        byId(id).carried ? [{ slot: 0, id: toolbox, amount: 1 }] : [],
      heldSlot: vi.fn(),
      clear(id) {
        byId(id).carried = false;
      },
      give(id) {
        const recipient = byId(id);
        if (recipient.full) drops.push(recipient.x);
        else recipient.carried = true;
      },
    },
    {
      liesNear: (id, _, radius) =>
        drops.some((x) => Math.abs(x - byId(id).x) <= radius),
    },
    toolbox,
  );
  for (const id of ids) sync.run(id);
  expect(drops[0]).toBe(0);
  const inReach = ids.filter(
    (id) => Math.abs(byId(id).x) <= 2 && !byId(id).carried,
  );
  const picker = inReach[pickerIndex % inReach.length] ?? asPlayerId("0");
  drops.shift();
  byId(picker).full = false;
  byId(picker).carried = true;
  const checked = vi.spyOn(sync, "grantIfMissing");
  new RecheckToolboxNearby(players, sync).run(picker);
  return { people, drops, picker, pickerX: byId(picker).x, checked };
}

it("covers every eligible neighbor after a pickup, including new overflow", async () => {
  await fc.assert(
    fc.property(
      fc.array(player, { minLength: 1, maxLength: 3 }),
      fc.integer({ min: 0, max: 3 }),
      (others, pickerIndex) => {
        const { people, drops, picker, pickerX, checked } = joinAndPickUp(
          others,
          pickerIndex,
        );
        for (const [index, person] of people.entries()) {
          const id = asPlayerId(String(index));
          if (
            id === picker ||
            Math.abs(person.x - pickerX) > TOOLBOX_SPEC.recheckRadius
          ) {
            expect(checked).not.toHaveBeenCalledWith(id);
            continue;
          }
          expect(checked).toHaveBeenCalledWith(id);
          if (person.mode === "survival" || person.mode === "adventure") {
            expect(
              person.carried ||
                drops.some(
                  (x) => Math.abs(x - person.x) <= TOOLBOX_SPEC.atFeetRadius,
                ),
            ).toBe(true);
          }
        }
      },
    ),
  );
});

it("drops a second toolbox for the other full player standing beside the picker", () => {
  const { drops, people } = joinAndPickUp(
    [{ mode: "survival", carried: false, full: true, x: 1 }],
    0,
  );
  expect(people[0]?.carried).toBe(true);
  expect(drops).toEqual([1]);
});
