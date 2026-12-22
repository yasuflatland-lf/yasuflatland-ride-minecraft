import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { EditJobs } from "../../../src/application/build/editJobs";
import { AIR, blockStateOf } from "../../../src/domain/build/blockState";
import type {
  EditKind,
  PlannedChange,
} from "../../../src/domain/build/edit/change";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { NETHER_RANGE, OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import {
  cellKey,
  FakeBuildPlayers,
  FakeFeedback,
  FakeSessions,
  FakeWorld,
  nether,
  overworld,
} from "./fakes";

const owner = asPlayerId("owner");
const other = asPlayerId("other");
const feet = cellOf({ x: -2, y: 64, z: 3 });
const head = { ...feet, y: feet.y + 1 };
const stone = blockStateOf("minecraft:stone");
function setup(ownerFeet = feet) {
  const repo = new FakeSessions();
  const world = new FakeWorld();
  const players = new FakeBuildPlayers();
  const log = { warn: vi.fn() };
  players.occupants.set(owner, {
    dimensionId: overworld,
    feet: ownerFeet,
  });
  const jobs = new EditJobs(repo, world, new FakeFeedback(), log, players);
  const start = (
    plan: Iterable<PlannedChange>,
    kind: EditKind = "undoable",
    player = owner,
  ) => {
    repo.getOrCreate(player).beginEdit();
    jobs.start(player, overworld, plan, kind);
  };
  return { repo, world, players, log, jobs, start };
}

it("moves only the owner after every edit kind writes feet or head", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom<EditKind>("undoable", "undo", "irreversible"),
      fc.boolean(),
      (kind, atHead) => {
        const e = setup();
        e.players.occupants.set(other, { dimensionId: overworld, feet });
        e.start([{ cell: atHead ? head : feet, after: stone }], kind);
        e.jobs.step();
        expect(e.players.moves).toEqual([
          { playerId: owner, cell: { ...feet, y: atHead ? 66 : 65 } },
        ]);
      },
    ),
  );
});

it("escapes above the dimension ceiling when no air pair exists below it", () => {
  const e = setup();
  const netherFeet = cellOf({ ...feet, y: 100 });
  e.players.occupants.set(owner, {
    dimensionId: nether,
    feet: netherFeet,
  });
  e.world.heightRanges.set(nether, NETHER_RANGE);
  for (let y = netherFeet.y + 1; y <= NETHER_RANGE.maxY; y++) {
    e.world.put(
      cellOf({ ...netherFeet, y }),
      blockStateOf("minecraft:netherrack"),
    );
  }
  for (let y = NETHER_RANGE.maxY + 1; y <= OVERWORLD_RANGE.maxY; y++) {
    e.world.unreadableCells.add(cellKey(cellOf({ ...netherFeet, y })));
  }
  e.repo.getOrCreate(owner).beginEdit();
  e.jobs.start(owner, nether, [{ cell: netherFeet, after: stone }], "undoable");
  e.jobs.step();
  expect(e.players.moves).toEqual([
    { playerId: owner, cell: { ...netherFeet, y: NETHER_RANGE.maxY + 1 } },
  ]);
});

it("finishes without moving an owner who was not buried by the edit or no longer needs escape", async () => {
  const reason = fc.oneof(
    fc
      .constantFrom("minecraft:tall_grass", "minecraft:water", "minecraft:lava")
      .map((block) => ({ kind: "untouched", block }) as const),
    fc
      .constantFrom("unchanged", "refused", "protected", "conflict")
      .map((outcome) => ({ kind: "skipped", outcome }) as const),
    fc
      .constantFrom("absent", "dimension")
      .map((occupant) => ({ kind: "at write", occupant }) as const),
    fc
      .constantFrom("absent", "dimension", "open", "unreadable")
      .map((condition) => ({ kind: "at completion", condition }) as const),
  );
  const coordinate = fc.integer({ min: -128, max: 128 });
  await fc.assert(
    fc.property(
      reason,
      fc
        .record({
          x: coordinate,
          y: fc.integer({ min: 0, max: 100 }),
          z: coordinate,
        })
        .map(cellOf),
      (reason, feet) => {
        const e = setup(feet);
        const key = cellKey(feet);
        function* plan(): Generator<PlannedChange> {
          if (reason.kind === "untouched") {
            e.world.put(feet, blockStateOf(reason.block));
            yield { cell: cellOf({ ...feet, x: feet.x + 1 }), after: stone };
          } else if (reason.kind === "skipped") {
            e.world.put(feet, stone);
            if (reason.outcome === "refused") e.world.refusedCells.add(key);
            if (reason.outcome === "protected") e.world.protectedCells.add(key);
            yield {
              cell: feet,
              after:
                reason.outcome === "unchanged"
                  ? stone
                  : blockStateOf("minecraft:dirt"),
              ...(reason.outcome === "conflict" ? { expected: AIR } : {}),
            };
          } else {
            yield { cell: feet, after: stone };
            if (reason.kind === "at completion") {
              switch (reason.condition) {
                case "absent":
                  e.players.occupants.delete(owner);
                  break;
                case "dimension":
                  e.players.occupants.set(owner, { dimensionId: nether, feet });
                  break;
                case "open":
                  e.world.put(feet, blockStateOf("minecraft:water"));
                  break;
                case "unreadable":
                  e.world.unreadableCells.add(key);
                  break;
              }
            }
          }
        }
        if (reason.kind === "at write")
          vi.spyOn(e.players, "occupantOf").mockReturnValueOnce(
            reason.occupant === "absent"
              ? undefined
              : { dimensionId: nether, feet },
          );
        e.start(plan());
        e.jobs.step();
        expect(e.world.writes).toBe(reason.kind === "skipped" ? 0 : 1);
        if (reason.kind === "at write")
          expect(e.world.stateAt(overworld, feet)).toEqual(stone);
        expect(e.repo.get(owner)?.isEditing).toBe(false);
        expect(e.players.moves).toEqual([]);
        expect(e.log.warn).not.toHaveBeenCalled();
      },
    ),
  );
});

it("ignores an unreadable write even when the owner cell becomes readable at completion", () => {
  const e = setup();
  e.world.put(feet, stone);
  vi.spyOn(e.world, "stateAt").mockReturnValueOnce(undefined);
  const write = vi.spyOn(e.world, "setState");
  e.start([{ cell: feet, after: blockStateOf("minecraft:dirt") }]);
  e.jobs.step();
  expect(write).not.toHaveBeenCalled();
  expect(e.world.stateAt(overworld, feet)).toEqual(stone);
  expect(e.players.moves).toEqual([]);
  expect(e.repo.get(owner)?.isEditing).toBe(false);
  expect(e.log.warn).not.toHaveBeenCalled();
});

it("does not move after a plan fails even after a successful owner write", () => {
  const e = setup();
  function* plan() {
    yield { cell: feet, after: stone };
    throw new Error("plan failed");
  }
  e.start(plan());
  e.jobs.step();
  expect(e.players.moves).toEqual([]);
  expect(e.log.warn).toHaveBeenCalled();
});

it("isolates movement failure from history completion and another job", () => {
  const e = setup();
  vi.spyOn(e.players, "moveTo").mockImplementation(() => {
    throw new Error("teleport failed");
  });
  e.start([{ cell: feet, after: stone }]);
  e.start([{ cell: { ...feet, x: 20 }, after: stone }], "undoable", other);
  e.jobs.step();
  expect(e.repo.get(owner)?.hasHistory).toBe(true);
  expect(e.repo.get(other)?.hasHistory).toBe(true);
  expect(e.repo.get(owner)?.isEditing).toBe(false);
  expect(e.log.warn).toHaveBeenCalledWith(expect.stringContaining("unstuck"));
});

it("reads occupancy once per run and uses the current column on later ticks", () => {
  const e = setup();
  const read = vi.spyOn(e.players, "occupantOf");
  const later = cellOf({ ...feet, x: feet.x + 1 });
  const plan = Array.from({ length: BUILD_SPEC.blocksPerTick }, () => ({
    cell: { ...feet, x: 20 },
    after: stone,
  }));
  e.start([...plan, { cell: later, after: stone }]);
  e.jobs.step();
  expect(read).toHaveBeenCalledTimes(1);
  e.players.occupants.set(owner, {
    dimensionId: overworld,
    feet: later,
  });
  e.jobs.step();
  expect(read).toHaveBeenCalledTimes(3);
  expect(e.players.moves).toEqual([
    { playerId: owner, cell: { ...later, y: later.y + 1 } },
  ]);
});
