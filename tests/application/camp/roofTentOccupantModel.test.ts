import assert from "node:assert/strict";
import * as fc from "fast-check";
import { it, vi } from "vitest";
import { asRoofTentId, type RoofTentId } from "../../../src/domain/camp/ids";
import { ROOF_TENT_SPEC as spec } from "../../../src/domain/camp/spec";
import { asPlayerId, type PlayerId } from "../../../src/domain/shared/ids";
import { roofTentHarness } from "./roofTentHarness";

const tents = ["a", "b"].map(asRoofTentId);
const players = ["p", "q", "r"].map(asPlayerId);
const player = fc.constantFrom(...players);
const tent = fc.constantFrom(...tents);
const likely = fc.constantFrom(true, true, true, false);
const press = fc.record({
  kind: fc.constant("press"),
  player,
  tent,
  fromFoot: fc.boolean(),
  atFoot: likely,
  inReach: likely,
});
const poll = fc.record({
  kind: fc.constant("pollFoot"),
  player,
  tentsAtFoot: fc.subarray(tents),
  seesHint: fc.boolean(),
});
const tick = fc.record({
  kind: fc.constant("tick"),
  n: fc.integer({ min: 1, max: 25 }),
});
const answer = fc.record({
  kind: fc.constant("answerForm"),
  result: fc.constantFrom(
    "busy",
    "busy",
    "dismissed",
    "answered",
    "answered",
    "unavailable",
  ),
  choice: fc.constantFrom("exit", "sleep"),
});
const command = fc.oneof(
  { weight: 3, arbitrary: press },
  { weight: 2, arbitrary: poll },
  { weight: 3, arbitrary: tick },
  { weight: 2, arbitrary: answer },
  fc.record({ kind: fc.constant("setSneak"), player, on: fc.boolean() }),
  fc.record({
    kind: fc.constant("useItem"),
    player,
    opensOwnForm: fc.boolean(),
  }),
  fc.record({
    kind: fc.constant("setSeated"),
    player,
    tent,
    seated: fc.constantFrom(false, false, true, undefined),
  }),
  fc.record({ kind: fc.constant("playerGone"), player }),
  fc.record({ kind: fc.constant("setOnline"), player, on: likely }),
  fc.record({ kind: fc.constantFrom("loadTent", "unloadTent"), tent }),
);
type Command = typeof command extends fc.Arbitrary<infer C> ? C : never;
type Input<K extends Command["kind"]> = Extract<Command, { kind: K }>;
type Entry = {
  tent: RoofTentId;
  polls: number;
  forms: number;
  hints: number;
  due?: number;
  pending?: number;
};
type Tracking = { tent: RoofTentId; age: number; released: boolean };

// Mix single commands with related inputs so a form or dismount often follows entry.
const sequence = fc
  .array(
    fc.oneof(
      { weight: 8, arbitrary: command.map((c) => [c]) },
      {
        weight: 2,
        arbitrary: fc
          .tuple(player, tent, answer)
          .map(([player, tent, response]): Command[] => [
            {
              kind: "press",
              player,
              tent,
              fromFoot: false,
              atFoot: false,
              inReach: true,
            },
            { kind: "tick", n: spec.menuPollTicks },
            response,
            { kind: "tick", n: spec.menuPollTicks },
          ]),
      },
      {
        weight: 1,
        arbitrary: fc
          .tuple(player, tent, tick)
          .map(([player, tent, time]): Command[] => [
            { kind: "pollFoot", player, tentsAtFoot: [tent], seesHint: true },
            time,
            { kind: "setSeated", player, tent, seated: false },
            { kind: "tick", n: 1 },
          ]),
      },
    ),
    { maxLength: 32, size: "max" },
  )
  .map((parts) => parts.flat());

class OccupantModel {
  readonly harness = roofTentHarness({ tents, players });
  readonly world = this.harness.world;
  readonly loaded = this.harness.loaded;
  readonly execute = vi.spyOn(this.harness.enter, "execute");
  readonly leave = vi.spyOn(this.harness.leave, "execute");
  readonly expected = new Map<RoofTentId, PlayerId>();
  readonly tracked = new Map<PlayerId, Tracking>();
  readonly entries = new Map<PlayerId, Entry>();
  readonly claimed = new Set<PlayerId>();
  readonly disarmed = new Set<PlayerId>();
  readonly hinted = new Map<PlayerId, number>();
  readonly hidden = new Set<PlayerId>();

  readonly seats = new Map<PlayerId, RoofTentId | null>();
  readonly awaitingScan = new Set<RoofTentId>();
  readonly exited = new Set<PlayerId>();

  constructor() {
    this.world.conceal.mockImplementation((p) => {
      this.hidden.add(p);
    });
    this.world.reveal.mockImplementation((p) => {
      this.hidden.delete(p);
    });
    this.world.isSeated.mockImplementation((p, t) => this.seated(p, t));
  }

  seated(p: PlayerId, t: RoofTentId) {
    return !this.loaded.has(t) || this.seats.get(p) === null
      ? undefined
      : this.seats.get(p) === t;
  }

  track(p: PlayerId, t: RoofTentId) {
    this.awaitingScan.delete(t);
    const previous = this.tracked.get(p)?.tent;
    if (previous === t) return;
    if (previous && this.expected.get(previous) === p)
      this.awaitingScan.add(previous);
    this.tracked.set(p, { tent: t, age: 0, released: false });
  }

  exit(p: PlayerId, t: RoofTentId) {
    this.expected.delete(t);
    this.awaitingScan.delete(t);
    if (this.tracked.get(p)?.tent === t) this.tracked.delete(p);
    const other = this.tracked.get(p)?.tent;
    // Before a scan, a second record can still be watched and conceal the player again after the immediate reveal.
    if (!other || !this.loaded.has(other) || this.expected.get(other) !== p)
      this.exited.add(p);
    // I9. A valid menu exit, renewed sneak, or post-grace dismount (even with sneak held) clears the tent and reveals the player.
    assert(!this.world.occupants.has(t), "exit must clear the tent");
    assert(
      this.world.reveal.mock.calls.some(([id]) => id === p),
      "missing reveal",
    );
    this.seats.delete(p);
    assert(!this.hidden.has(p), "exit must reveal");
    assert(
      this.world.placeOutside.mock.calls.some(
        ([id, target]) => id === p && target === t,
      ),
    );
    assert(
      this.leave.mock.calls.some(
        ([cmd]) => cmd.playerId === p && cmd.tentId === t,
      ),
    );
  }

  attempt(p: PlayerId, t: RoofTentId) {
    const owner = this.expected.get(t);
    if (owner && owner !== p) {
      assert.equal(this.world.moveInside.mock.calls.length, 0);
      assert.deepEqual(this.world.showMessage.mock.calls.at(-1), [
        p,
        "tent_occupied",
      ]);
      return;
    }
    for (const id of this.loaded)
      if (this.expected.get(id) === p) {
        this.expected.delete(id);
        this.awaitingScan.delete(id);
      }
    this.expected.set(t, p);
    this.exited.delete(p);
    assert.deepEqual(this.world.moveInside.mock.calls.at(-1), [p, t]);
    assert(this.hidden.has(p));
    this.seats.set(p, t);
    this.disarmed.add(p);
    this.tracked.set(p, { tent: t, age: 0, released: false });
    this.entries.set(p, {
      tent: t,
      polls: 0,
      forms: 0,
      hints: 0,
      due: this.harness.now + spec.menuPollTicks,
    });
  }

  checkOccupancy() {
    // I1. One occupant per tent and one loaded tent per player, except for duplicate records awaiting the restore scan.
    const occupiedTents = new Set<RoofTentId>();
    for (const p of players) {
      const claims = this.world.occupiedBy(p);
      for (const t of claims) {
        assert(!occupiedTents.has(t), "multiple occupants in one tent");
        occupiedTents.add(t);
      }
      assert(
        claims.filter((t) => !this.awaitingScan.has(t)).length <= 1,
        "multiple loaded tents",
      );
    }
    // I8. Unloaded tents retain their records and receive no reseating or release.
    for (const [t] of this.world.setOccupant.mock.calls.splice(0))
      assert(this.loaded.has(t), "write to unloaded tent");
    for (const [, t] of this.world.reseat.mock.calls)
      assert(this.loaded.has(t), "reseat in unloaded tent");
    this.world.reseat.mockClear();

    for (const t of tents)
      assert.equal(
        this.world.occupants.get(t),
        this.expected.get(t),
        "saved occupant",
      );
  }

  check() {
    this.checkOccupancy();
    // I2. Each player can have at most one form open.
    for (const count of this.harness.open.values())
      assert(count <= 1, "concurrent forms");
    // I6. Presses and foot polls share one entry attempt per player per tick.
    const ids = this.execute.mock.calls.map(([cmd]) => cmd.playerId);
    assert.equal(new Set(ids).size, ids.length, "duplicate entry attempt");
    // I5. Only proximity sneak hints are rate-limited. Each entry permits one seated hint.
    for (const [p, hint] of this.harness.players.showHint.mock.calls.splice(
      0,
    )) {
      if (hint === "seated") {
        const e = this.entries.get(p);
        assert(e && ++e.hints <= 1, "duplicate seated hint");
      }
    }
  }

  async pollMenus() {
    this.execute.mockClear();
    this.claimed.clear();
    this.world.isSeated.mockClear();
    const before = this.harness.show.mock.calls.length;
    await this.harness.advance(1);
    // I3. Per-entry poll and form limits apply only to automatic opening, excluding taps and item uses.
    for (const [p, t] of this.world.isSeated.mock.calls) {
      const e = this.entries.get(p);
      assert(
        e && e.tent === t && e.due === this.harness.now,
        "unexpected menu poll",
      );
      assert(++e.polls <= spec.maxSeatingPolls);
      if (this.seated(p, t)) {
        assert(++e.forms <= spec.maxMenuAttempts);
        e.pending = this.harness.pending.find(
          (f) => f.player === p && f.index >= before,
        )?.index;
        assert(
          this.harness.show.mock.calls
            .slice(before)
            .some(([id, target]) => id === p && target === t),
        );
        e.due = undefined;
      } else
        e.due =
          e.forms || e.polls === spec.maxSeatingPolls
            ? undefined
            : this.harness.now + spec.menuPollTicks;
    }
    for (const [p, e] of this.entries) {
      if (e.due !== this.harness.now) continue;
      assert(
        !this.harness.flags(p).online ||
          !this.loaded.has(e.tent) ||
          this.expected.get(e.tent) !== p,
        "missed menu poll",
      );
      e.due = undefined;
    }
    assert.equal(
      this.harness.show.mock.calls.length - before,
      this.world.isSeated.mock.calls.filter(([p, t]) => this.seated(p, t))
        .length,
    );
  }

  restore() {
    const scan = (this.harness.now - 1) % spec.restoreScanTicks === 0;
    if (scan) {
      this.awaitingScan.clear();
      for (const p of players) {
        const records = [...this.loaded].filter(
          (t) => this.expected.get(t) === p,
        );
        const keep =
          records.find((t) => this.seated(p, t)) ??
          records.find((t) => this.tracked.get(p)?.tent === t) ??
          records[0];
        if (!keep) continue;
        for (const t of records) if (t !== keep) this.expected.delete(t);
        this.track(p, keep);
        this.exited.delete(p);
      }
    }
  }

  async step() {
    await this.pollMenus();
    this.restore();
    this.watchOccupants();
    this.checkDepartures();
    this.check();
  }

  watchOccupants() {
    this.world.reseat.mockClear();
    this.world.moveInside.mockClear();
    this.world.placeOutside.mockClear();
    this.leave.mockClear();
    this.world.reveal.mockClear();
    this.world.conceal.mockClear();
    this.harness.watch.tick();
    let exits = 0;
    const reseats = [];
    let refreshes = 0;
    for (const [p, state] of this.tracked) {
      const t = state.tent;
      if (!this.loaded.has(t)) {
        this.tracked.delete(p);
        assert(!this.hidden.has(p));
        continue;
      }
      const { online, sneaking } = this.harness.flags(p);
      const seat = this.seated(p, t);
      if (
        !online ||
        (state.released && sneaking) ||
        (seat === false && state.age >= spec.entryGraceTicks)
      ) {
        exits++;
        this.exit(p, t);
        continue;
      }
      if (!sneaking) state.released = true;
      if (seat === true && state.age % spec.concealRefreshTicks === 0) {
        // A tap or reload can resume the other tent's watch between exit and this tick.
        this.exited.delete(p);
        refreshes++;
        assert(this.world.conceal.mock.calls.some(([id]) => id === p));
      }
      if (seat !== undefined) state.age++;
      if (seat === false) reseats.push([p, t]);
    }
    assert.equal(this.world.conceal.mock.calls.length, refreshes);
    assert.equal(this.world.moveInside.mock.calls.length, 0);
    assert.equal(this.leave.mock.calls.length, exits);
    assert.equal(this.world.placeOutside.mock.calls.length, exits);
    assert.deepEqual(
      this.world.reseat.mock.calls.slice().sort(),
      reseats.sort(),
    );
  }

  checkDepartures() {
    // I4. Gone or offline players lose loaded claims by the next tick. Reloaded records wait for their first restore scan.
    for (const p of players) {
      if (!this.harness.flags(p).online)
        for (const t of this.loaded)
          if (!this.awaitingScan.has(t))
            assert.notEqual(this.world.occupants.get(t), p, "offline occupant");
    }
    for (const p of this.exited)
      assert(!this.hidden.has(p), "still concealed after exit");
    this.exited.clear();
  }

  async dispatch(c: Command) {
    this.world.showMessage.mockClear();
    this.world.moveInside.mockClear();
    this.world.placeOutside.mockClear();
    this.leave.mockClear();
    this.harness.sleep.execute.mockClear();

    this.world.reveal.mockClear();
    switch (c.kind) {
      case "tick":
        return this.tick(c);
      case "loadTent":
        return this.loadTent(c);
      case "unloadTent":
        return this.unloadTent(c);
      case "setOnline":
        return this.setOnline(c);
      case "setSneak":
        return this.setSneak(c);
      case "setSeated":
        return this.setSeated(c);
      case "playerGone":
        return this.playerGone(c);
      case "press":
        return this.press(c);
      case "pollFoot":
        return this.pollFoot(c);
      case "useItem":
        return this.useItem(c);
      case "answerForm":
        return this.answerForm(c);
    }
  }

  async tick(c: Input<"tick">) {
    for (let i = 0; i < c.n; i++) await this.step();
  }

  loadTent(c: { tent: RoofTentId }) {
    this.harness.setLoaded(c.tent, true);
    const occupant = this.expected.get(c.tent);
    if (occupant && this.tracked.get(occupant)?.tent !== c.tent)
      this.awaitingScan.add(c.tent);
  }

  unloadTent(c: { tent: RoofTentId }) {
    this.harness.setLoaded(c.tent, false);
  }

  setOnline(c: Input<"setOnline">) {
    this.harness.flags(c.player).online = c.on;
  }

  setSneak(c: Input<"setSneak">) {
    this.harness.flags(c.player).sneaking = c.on;
  }

  setSeated(c: Input<"setSeated">) {
    if (this.expected.get(c.tent) === c.player && this.loaded.has(c.tent)) {
      if (c.seated === undefined) this.seats.set(c.player, null);
      else if (c.seated) this.seats.set(c.player, c.tent);
      else this.seats.delete(c.player);
    }
  }

  playerGone(c: Input<"playerGone">) {
    const p = c.player;
    this.harness.flags(p).online = false;
    const state = this.tracked.get(p);
    this.harness.watch.playerGone(p);
    if (state && this.loaded.has(state.tent)) this.exit(p, state.tent);
    else assert.equal(this.leave.mock.calls.length, 0);
    this.tracked.delete(p);
  }

  press(c: Input<"press">) {
    const before = this.harness.show.mock.calls.length;
    const { player: p, tent: t, fromFoot, atFoot, inReach } = c;
    const { online, sneaking } = this.harness.flags(p);
    if (!online || !this.loaded.has(t)) return;
    assert.equal(
      this.harness.entry.claimPress(p, this.harness.now),
      !this.claimed.has(p),
    );
    if (this.claimed.has(p)) return;
    this.claimed.add(p);
    this.harness.entry.press({
      playerId: p,
      tentId: t,
      fromFoot,
      atFoot,
      inReach,
      sneaking,
    });
    if (!fromFoot && this.expected.get(t) === p) {
      this.track(p, t);
      assert.equal(this.harness.show.mock.calls.length, before + 1);
    } else if (sneaking && (fromFoot ? atFoot : inReach)) this.attempt(p, t);
    else if (!fromFoot && inReach)
      assert.deepEqual(this.harness.players.showHint.mock.calls.at(-1), [
        p,
        "sneak",
      ]);
  }

  pollFoot(c: Input<"pollFoot">) {
    const { player: p, seesHint } = c;
    const { online, sneaking } = this.harness.flags(p);
    if (!online) return;
    const nearby = c.tentsAtFoot.filter((t) => this.loaded.has(t));
    const riding = tents.some((t) => this.seated(p, t));
    this.harness.entry.pollFoot({
      playerId: p,
      tentsAtFoot: nearby,
      seesHint,
      sneaking,
      riding,
      tick: this.harness.now,
    });
    if (!sneaking || !nearby.length) this.disarmed.delete(p);
    if (
      !riding &&
      !sneaking &&
      seesHint &&
      this.harness.now - (this.hinted.get(p) ?? -Infinity) >=
        spec.entryHintTicks
    ) {
      assert.deepEqual(this.harness.players.showHint.mock.calls, [
        [p, "sneak"],
      ]);
      this.hinted.set(p, this.harness.now);
    } else assert.equal(this.harness.players.showHint.mock.calls.length, 0);
    const free = nearby.find((t) => !this.expected.has(t));
    if (
      free &&
      sneaking &&
      !riding &&
      !this.claimed.has(p) &&
      !this.disarmed.has(p)
    ) {
      this.claimed.add(p);
      this.attempt(p, free);
    }
  }

  useItem(c: Input<"useItem">) {
    const before = this.harness.show.mock.calls.length;
    if (this.harness.flags(c.player).online)
      this.harness.menu.onItemUse(c.player, c.opensOwnForm);
    // I7. An item with its own form takes priority over the tent menu.
    if (c.opensOwnForm)
      assert.equal(this.harness.show.mock.calls.length, before);
  }

  async answerForm(c: Input<"answerForm">) {
    const form = this.harness.pending.shift();
    if (!form) return;
    const { player: p, tent: t, index } = form;
    const current = this.expected.get(t) === p && this.loaded.has(t);
    const valid = this.harness.flags(p).online;
    form.resolve(c);
    await this.harness.show.mock.results[index]?.value;
    const answered = valid && c.result === "answered";
    const sleep =
      answered &&
      c.choice === "sleep" &&
      (current || !this.loaded.has(t) || !this.expected.has(t));
    assert.deepEqual(
      this.harness.sleep.execute.mock.calls,
      sleep ? [[{ playerId: p, tentId: t }]] : [],
    );
    if (answered && c.choice === "exit" && current) this.exit(p, t);
    const e = this.entries.get(p);
    if (e?.pending === index && current && valid) {
      if (
        c.result === "busy" &&
        e.forms < spec.maxMenuAttempts &&
        e.polls < spec.maxSeatingPolls
      )
        e.due = this.harness.now + spec.menuPollTicks;
      else if (c.result !== "answered")
        assert.deepEqual(this.harness.players.showHint.mock.calls, [
          [p, "seated"],
        ]);
      else assert.equal(this.harness.players.showHint.mock.calls.length, 0);
    }
  }
}

async function run(commands: readonly Command[]) {
  const model = new OccupantModel();
  for (const c of commands) {
    await model.dispatch(c);
    model.check();
  }
}

it("any sequence of presses, foot polls, item uses, sneak and seat changes, form answers, departures, tent loads and ticks keeps the nine roof tent occupancy invariants", async () => {
  await fc.assert(fc.asyncProperty(sequence, run));
});

it("starts a fresh watch when re-entering before the menu exit is observed", async () => {
  const player = asPlayerId("p"),
    tent = asRoofTentId("a");
  await run([
    { kind: "pollFoot", player, tentsAtFoot: [tent], seesHint: true },
    { kind: "tick", n: 5 },
    { kind: "setSeated", player, tent, seated: false },
    { kind: "tick", n: 1 },
    { kind: "answerForm", result: "answered", choice: "exit" },
    {
      kind: "press",
      player,
      tent,
      fromFoot: false,
      atFoot: false,
      inReach: true,
    },
    { kind: "tick", n: 5 },
    { kind: "answerForm", result: "busy", choice: "exit" },
    { kind: "tick", n: 5 },
  ]);
});

const a = asRoofTentId("a");
const b = asRoofTentId("b");
function pressTent(tent: RoofTentId): Input<"press"> {
  return {
    kind: "press",
    player: asPlayerId("p"),
    tent,
    fromFoot: false,
    atFoot: false,
    inReach: true,
  };
}

it("restores the only loaded record after a menu exit from another tent", async () => {
  await run([
    pressTent(b),
    { kind: "tick", n: 1 },
    { kind: "unloadTent", tent: b },
    pressTent(a),
    { kind: "tick", n: 19 },
    { kind: "answerForm", result: "answered", choice: "exit" },
    { kind: "loadTent", tent: b },
    { kind: "tick", n: 1 },
  ]);
});

it("restores the only loaded record when the tracked tent is unloaded", async () => {
  await run([
    pressTent(b),
    { kind: "tick", n: 1 },
    { kind: "unloadTent", tent: b },
    pressTent(a),
    { kind: "tick", n: 19 },
    { kind: "unloadTent", tent: a },
    { kind: "loadTent", tent: b },
    { kind: "tick", n: 1 },
  ]);
});

it("keeps watching the second tent when the first tent's form is answered with exit", async () => {
  await run([
    pressTent(a),
    { kind: "tick", n: 5 },
    { kind: "unloadTent", tent: a },
    pressTent(b),
    { kind: "loadTent", tent: a },
    { kind: "answerForm", result: "answered", choice: "exit" },
    { kind: "tick", n: 1 },
  ]);
});

it("allows concealment when a tap resumes tracking another saved tent after exit", async () => {
  await run([
    pressTent(a),
    { kind: "tick", n: 1 },
    { kind: "unloadTent", tent: a },
    pressTent(b),
    { kind: "tick", n: 5 },
    { kind: "loadTent", tent: a },
    { kind: "answerForm", result: "answered", choice: "exit" },
    { kind: "setSeated", player: asPlayerId("p"), tent: a, seated: true },
    pressTent(a),
    { kind: "tick", n: 1 },
  ]);
});

it("allows concealment when the watched tent reloads between exit and the next tick", async () => {
  await run([
    pressTent(a),
    { kind: "tick", n: 5 },
    { kind: "unloadTent", tent: a },
    pressTent(b),
    { kind: "loadTent", tent: a },
    { kind: "unloadTent", tent: b },
    { kind: "answerForm", result: "answered", choice: "exit" },
    { kind: "loadTent", tent: b },
    { kind: "setSeated", player: asPlayerId("p"), tent: b, seated: true },
    { kind: "tick", n: 1 },
  ]);
});
