import { expect, it, vi } from "vitest";
import { LoadStructure } from "../../../src/application/build/loadStructure";
import { AIR } from "../../../src/domain/build/blockState";
import { DEFAULT_PLACEMENT } from "../../../src/domain/build/placer/memory";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { FakeFeedback, FakeSessions } from "./fakes";

const playerId = asPlayerId("builder");
const name = structureHandle("mystructure:house");
function setup(size = { x: 3, y: 1, z: 2 }) {
  const repo = new FakeSessions();
  const feedback = new FakeFeedback();
  const memory = {
    placementOf: vi.fn(() => DEFAULT_PLACEMENT),
    remember: vi.fn(),
  };
  const load = new LoadStructure(
    repo,
    { find: (key) => (key === "house" ? { name, size } : undefined) },
    memory,
    feedback,
  );
  return { memory, repo, feedback, load };
}
it.each([
  [3, 1, 2, 6],
  [64, 384, 64, 1572864],
] as const)(
  "loads %i x %i x %i without a copy limit",
  (x, y, z, blockCount) => {
    const size = { x, y, z };
    const { repo, feedback, load } = setup(size);
    expect(load.execute({ playerId, name: "house" })).toBe("loaded");
    expect(repo.get(playerId)?.clipboard).toEqual({
      contents: { kind: "borrowed", handle: name },
      size,
      blockCount,
      material: AIR,
      placement: { kind: "centered", lift: 0 },
      facing: "north",
    });
    expect(feedback.messages).toEqual([{ message: "pasteTapPosition" }]);
  },
);
it("creates no session for a missing name", () => {
  const { repo, feedback, load } = setup();
  expect(load.execute({ playerId, name: "missing" })).toBe("notFound");
  expect(repo.get(playerId)).toBeUndefined();
  expect(feedback.messages).toEqual([{ message: "structureNotFound" }]);
});
it("reports an ongoing edit", () => {
  const { repo, feedback, load } = setup();
  repo.getOrCreate(playerId).beginEdit();
  expect(load.execute({ playerId, name: "house" })).toBe("busy");
  expect(feedback.messages).toEqual([{ message: "busy" }]);
});

it("uses the remembered placement of the resolved full name", () => {
  const { memory, load, repo } = setup();
  memory.placementOf.mockReturnValue({ front: "west", lift: -4 });
  load.execute({ playerId, name: "house" });
  expect(memory.placementOf).toHaveBeenCalledWith(name);
  expect(repo.get(playerId)?.clipboard).toMatchObject({
    facing: "east",
    placement: { kind: "centered", lift: -4 },
  });
});
