import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { LoadStructure } from "../../../src/application/build/loadStructure";
import type { StructureReader } from "../../../src/application/build/ports/structureReader";
import { SurveyStructures } from "../../../src/application/build/surveyStructures";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import {
  borrowedClipboard,
  frontOf,
  isReading,
} from "../../../src/domain/build/clipboard/clipboard";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { type Cell, cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { cell } from "../../support/arbitraries";
import { playerId } from "../../support/buildValues";
import { fakePlacerMemory, nether } from "./fakes";
import { wandFixture } from "./fakes/pressWand";

const size = { x: 3, y: 2, z: 3 };
const name = structureHandle("pack:room");
const spot = {
  cell: cellOf({ x: 1, y: 64, z: 3 }),
  dimensionId: nether,
  facing: "west",
} as const;
const northDoor = ({ x, z }: Cell) =>
  x === 1 && z === 0 ? "minecraft:wooden_door" : "minecraft:air";
const stateAt = () => undefined;
function setup(
  open: StructureReader["open"] = () => ({ size, stateAt, typeAt: northDoor }),
) {
  const { repo, feedback, press, standOf } = wandFixture();
  const memory = fakePlacerMemory();
  const survey = new SurveyStructures(repo, { open });
  const load = new LoadStructure(
    repo,
    { find: (key) => ({ name: structureHandle(key), size }) },
    memory,
    feedback,
    { standOf: () => spot },
    survey,
  );
  load.execute({ playerId, name, typed: false });
  const session = repo.getOrCreate(playerId);
  return { repo, session, survey, memory, load, press, standOf };
}
it("settles north at the original spot without remembering a front", () => {
  const { survey, session, memory } = setup();
  expect(isReading(session.clipboard)).toBe(true);
  expect(survey.step()).toEqual([playerId]);
  expect(session.clipboard && frontOf(session.clipboard)).toBe("north");
  expect(isReading(session.clipboard)).toBe(false);
  expect(session.flow).toMatchObject({ spot });
  expect(memory.remember).not.toHaveBeenCalled();
  expect(survey.step()).toEqual([]);
});
it("preserves the spot taken by a tap while reading", () => {
  fc.assert(
    fc.property(cell, (position) => {
      const { survey, session, press, standOf } = setup();
      const moved = { ...spot, cell: position, facing: "east" as const };
      standOf.mockReturnValueOnce(moved);
      press.execute({
        playerId,
        dimensionId: nether,
        tick: 0,
        quietTicks: 0,
        intent: "tapPaste",
        tap: blockTapOf(nether, spot.cell, "up"),
      });
      expect(session.flow).toMatchObject({ spot: moved });
      survey.step();
      expect(session.flow).toMatchObject({ spot: moved });
    }),
  );
});
it.each([undefined, () => undefined, () => "minecraft:stone"])(
  "falls back to south for missing, unreadable or doorless data (%s)",
  (typeAt) => {
    const { survey, session } = setup(
      () => typeAt && { size, stateAt, typeAt },
    );
    expect(survey.step()).toEqual([playerId]);
    expect(isReading(session.clipboard)).toBe(false);
    expect(session.clipboard && frontOf(session.clipboard)).toBe("south");
  },
);
it("replaces the previous scan when choosing another structure", () => {
  const old = vi.fn(northDoor);
  const { survey, session, load } = setup((handle) => ({
    size,
    stateAt,
    typeAt: handle === name ? old : () => "minecraft:air",
  }));
  load.execute({ playerId, name: "pack:other", typed: false });
  expect(survey.step()).toEqual([playerId]);
  expect(old).not.toHaveBeenCalled();
  expect(session.clipboard && frontOf(session.clipboard)).toBe("south");
});
it.each(["end", "remove", "replace"] as const)(
  "stops reading after %s",
  (action) => {
    const typeAt = vi.fn(northDoor);
    const { repo, survey, session } = setup(() => ({ size, stateAt, typeAt }));
    if (action === "end") session.endPasting();
    if (action === "remove") repo.remove(playerId);
    if (action === "replace")
      session.loadStructure(
        borrowedClipboard({
          name: structureHandle("pack:other"),
          size,
          front: undefined,
          lift: 0,
        }),
        spot,
      );
    expect(survey.step()).toEqual([]);
    expect(typeAt).not.toHaveBeenCalled();
  },
);
it("shares one budget across players and finishes both scans", () => {
  const budget = BUILD_SPEC.scanCellsPerTick;
  const typeAt = vi.fn(() => undefined);
  const { survey, load } = setup(() => ({
    size: { x: budget, y: 1, z: 1 },
    typeAt,
    stateAt,
  }));
  const other = asPlayerId("second");
  load.execute({ playerId: other, name, typed: false });
  expect(survey.step()).toEqual([]);
  expect(typeAt).toHaveBeenCalledTimes(budget);
  expect(survey.step()).toEqual([]);
  expect(typeAt).toHaveBeenCalledTimes(2 * budget);
  // The top layer still needs one decision per cell.
  expect(survey.step()).toEqual([]);
  expect(survey.step()).toEqual([playerId, other]);
});

it("charges state reads that finish a cell against the next player's share", () => {
  const budget = BUILD_SPEC.scanCellsPerTick;
  const slabs = vi.fn(() => "minecraft:stone_slab");
  const air = vi.fn(() => "minecraft:air");
  const states = vi.fn(stateAt);
  const { survey, load } = setup((handle) => ({
    size: { x: 1, y: budget, z: 1 },
    typeAt: handle === name ? slabs : air,
    stateAt: states,
  }));
  load.execute({
    playerId: asPlayerId("second"),
    name: "pack:air",
    typed: false,
  });
  expect(survey.step()).toEqual([]);
  const spent =
    slabs.mock.calls.length +
    states.mock.calls.length * BUILD_SPEC.scanStateReadCost;
  expect(spent).toBeGreaterThan(budget / 2);
  expect(air).toHaveBeenCalledTimes(budget - spent);
});

it("replaces completed ghosts immediately and scans a remembered front without settling it", () => {
  const { survey, session, memory, load } = setup((handle) => ({
    size,
    stateAt,
    typeAt: handle === name ? northDoor : () => "minecraft:stone",
  }));
  expect(survey.ghostsOf(playerId)).toBeUndefined();
  survey.step();
  expect(survey.ghostsOf(playerId)).toHaveLength(2);
  memory.placementOf.mockReturnValue({ front: "east", lift: 0 });
  const settle = vi.spyOn(session, "settleFront");
  load.execute({ playerId, name: "pack:other", typed: false });
  expect(isReading(session.clipboard)).toBe(false);
  expect(survey.ghostsOf(playerId)).toBeUndefined();
  expect(survey.step()).toEqual([]);
  expect(settle).not.toHaveBeenCalled();
  const blocks = survey.ghostsOf(playerId);
  expect(blocks).toHaveLength(18);
  survey.step();
  expect(survey.ghostsOf(playerId)).toBe(blocks);
  session.endPasting();
  expect(survey.ghostsOf(playerId)).toBeUndefined();
});

it("spends the full budget on unfinished scans and never exposes partial blocks", () => {
  const typeAt = vi.fn(() => "minecraft:stone");
  const { survey, load, memory } = setup((handle) =>
    handle === name
      ? { size, stateAt, typeAt: northDoor }
      : {
          size: { x: 1, y: BUILD_SPEC.scanCellsPerTick + 1, z: 1 },
          stateAt,
          typeAt,
        },
  );
  survey.step();
  memory.placementOf.mockReturnValue({ front: "west", lift: 0 });
  const other = asPlayerId("other");
  load.execute({ playerId: other, name: "pack:tower", typed: false });
  survey.step();
  expect(typeAt).toHaveBeenCalledTimes(BUILD_SPEC.scanCellsPerTick);
  expect(survey.ghostsOf(other)).toBeUndefined();
  survey.step();
  expect(survey.ghostsOf(other)).toHaveLength(BUILD_SPEC.scanCellsPerTick + 1);
});

it("has no ghosts when opening fails", () => {
  const { survey } = setup(() => undefined);
  survey.step();
  expect(survey.ghostsOf(playerId)).toBeUndefined();
});

it("finds a late entrance without reading more states after ghost overflow", () => {
  const states = vi.fn(stateAt);
  const size = { x: 32, y: 4, z: 32 };
  const { survey, session } = setup(() => ({
    size,
    typeAt: ({ x, y, z }) => {
      if (y < 2) return "minecraft:glass";
      if (y === 3 && x === 16 && z === 0) return "minecraft:wooden_door";
      return "minecraft:oak_slab";
    },
    stateAt: states,
  }));
  expect(size.x * size.z * 2).toBeGreaterThan(BUILD_SPEC.ghostLimit);
  expect(survey.step()).toEqual([]);
  expect(survey.step()).toEqual([]);
  expect(survey.step()).toEqual([]);
  expect(survey.step()).toEqual([playerId]);
  expect(session.clipboard && frontOf(session.clipboard)).toBe("north");
  expect(survey.ghostsOf(playerId)).toBe("tooMany");
  expect(states).not.toHaveBeenCalled();
});
