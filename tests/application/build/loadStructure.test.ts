import { expect, it, vi } from "vitest";
import { LoadStructure } from "../../../src/application/build/loadStructure";
import { ResolvePasteTarget } from "../../../src/application/build/resolvePasteTarget";
import { AIR } from "../../../src/domain/build/blockState";
import { frontOf } from "../../../src/domain/build/clipboard/clipboard";
import { DEFAULT_FRONT } from "../../../src/domain/build/placer/memory";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { buildFixture } from "../../support/buildFixture";
import { playerId } from "../../support/buildValues";
import { FakeGroundProbe, fakePlacerMemory, nether } from "./fakes";

const name = structureHandle("mystructure:house");
const spot = {
  cell: cellOf({ x: 10, y: 64, z: 10 }),
  dimensionId: nether,
  facing: "east",
} as const;
function setup(size = { x: 3, y: 1, z: 2 }) {
  const { repo, feedback } = buildFixture();
  repo.remove(playerId);
  const memory = fakePlacerMemory();
  const begin = vi.fn();
  const load = new LoadStructure(
    repo,
    { find: (key) => (key === "house" ? { name, size } : undefined) },
    memory,
    feedback,
    { standOf: () => spot },
    { begin },
  );
  return { memory, repo, feedback, load, begin };
}
it.each([
  [3, 1, 2, 6],
  [64, 384, 64, 1572864],
] as const)(
  "loads %i x %i x %i without a copy limit",
  (x, y, z, blockCount) => {
    const size = { x, y, z };
    const { repo, feedback, load } = setup(size);
    expect(load.execute({ playerId, typed: true, name: "house" })).toBe(
      "loaded",
    );
    expect(repo.get(playerId)?.clipboard).toEqual({
      contents: { kind: "borrowed", handle: name, reading: true },
      size,
      blockCount,
      material: AIR,
      placement: { kind: "front", lift: 0 },
      facing: "north",
    });
    expect(feedback.messages).toEqual([]);
    expect(repo.get(playerId)?.flow).toMatchObject({ spot });
  },
);
it("creates no session for a missing name", () => {
  const { repo, feedback, load, memory } = setup();
  expect(load.execute({ playerId, typed: true, name: "missing" })).toBe(
    "notFound",
  );
  expect(memory.noteTyped).not.toHaveBeenCalled();
  expect(repo.get(playerId)).toBeUndefined();
  expect(feedback.messages).toEqual([{ message: "structureNotFound" }]);
});
it.each([
  ["edit", "busy"],
  ["terrain", "busyTerrain"],
] as const)("reports an ongoing edit (%s)", (run, message) => {
  const { repo, feedback, load, memory } = setup();
  repo.getOrCreate(playerId).beginEdit(run);
  expect(load.execute({ playerId, typed: true, name: "house" })).toBe("busy");
  expect(memory.noteTyped).not.toHaveBeenCalled();
  expect(feedback.messages).toEqual([{ message }]);
});

it("uses the default front and keeps the remembered lift when the front is unset", () => {
  const { memory, load, repo, begin } = setup();
  memory.placementOf.mockReturnValue({ front: undefined, lift: 3 });
  load.execute({ playerId, typed: false, name: "house" });
  expect(begin).toHaveBeenCalledExactlyOnceWith(playerId);
  expect(
    new ResolvePasteTarget(repo, new FakeGroundProbe()).execute({
      playerId,
      dimensionId: nether,
      tick: 0,
    }).kind,
  ).toBe("reading");
  const clipboard = repo.get(playerId)?.clipboard;
  expect(clipboard?.placement).toEqual({ kind: "front", lift: 3 });
  expect(clipboard && frontOf(clipboard)).toBe(DEFAULT_FRONT);
});

it("surveys the resolved structure while its remembered placement is immediately available", () => {
  const { memory, load, repo, begin } = setup();
  memory.placementOf.mockReturnValue({ front: "west", lift: -4 });
  load.execute({ playerId, typed: true, name: "house" });
  expect(begin).toHaveBeenCalledExactlyOnceWith(playerId);
  expect(
    new ResolvePasteTarget(repo, new FakeGroundProbe()).execute({
      playerId,
      dimensionId: nether,
      tick: 0,
    }).kind,
  ).toBe("target");
  expect(memory.noteTyped).toHaveBeenCalledExactlyOnceWith(name);
  expect(memory.placementOf).toHaveBeenCalledWith(name);
  expect(repo.get(playerId)?.clipboard).toMatchObject({
    facing: "east",
    placement: { kind: "front", lift: -4 },
  });
});

it("does not record list choices as typed names", () => {
  const { load, memory } = setup();
  expect(load.execute({ playerId, name: "house", typed: false })).toBe(
    "loaded",
  );
  expect(memory.noteTyped).not.toHaveBeenCalled();
});
