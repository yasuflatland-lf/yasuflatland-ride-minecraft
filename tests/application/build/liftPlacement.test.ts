import { expect, it } from "vitest";
import { LiftPlacement } from "../../../src/application/build/liftPlacement";
import { AIR } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { borrowedClipboard } from "../../../src/domain/build/clipboard/clipboard";
import { selectionOf } from "../../../src/domain/build/selection";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { structureClipboard } from "../../support/buildClipboard";
import { playerId } from "../../support/buildValues";
import { FakeFeedback, FakeSessions, fakePlacerMemory, nether } from "./fakes";

it.each([
  [1, undefined],
  [-1, undefined],
  [1, "west"],
  [-1, "west"],
] as const)(
  "applies delta %i and preserves the remembered front %s",
  (delta, front) => {
    const repo = new FakeSessions(),
      memory = fakePlacerMemory();
    const name = structureHandle("mystructure:house");
    memory.placementOf.mockReturnValue({ front, lift: 0 });
    repo.getOrCreate(playerId).loadStructure(
      borrowedClipboard({
        name,
        size: { x: 2, y: 1, z: 1 },
        front: front ?? "south",
        lift: 0,
      }),
      undefined,
    );
    expect(
      new LiftPlacement(repo, memory, new FakeFeedback()).execute({
        playerId,
        delta,
      }),
    ).toBe("lifted");
    expect(memory.remember).toHaveBeenCalledWith(name, {
      front,
      lift: delta,
    });
  },
);
it("ignores absent sessions and owned clipboards without accessing memory", () => {
  const repo = new FakeSessions(),
    memory = fakePlacerMemory();
  const lift = new LiftPlacement(repo, memory, new FakeFeedback());
  expect(lift.execute({ playerId, delta: 1 })).toBe("ignored");
  const cell = cellOf({ x: 0, y: 0, z: 0 }),
    box = cellBox(cell, cell);
  repo
    .getOrCreate(playerId)
    .completeCopy(selectionOf(nether, box, AIR), structureClipboard(box));
  expect(lift.execute({ playerId, delta: -1 })).toBe("ignored");
  expect(memory.remember).not.toHaveBeenCalled();
  expect(memory.placementOf).not.toHaveBeenCalled();
});

it("refuses changes during reading without touching the session or memory", () => {
  const repo = new FakeSessions(),
    memory = fakePlacerMemory(),
    feedback = new FakeFeedback();
  const session = repo.getOrCreate(playerId);
  const clipboard = borrowedClipboard({
    name: structureHandle("pack:room"),
    size: { x: 3, y: 1, z: 3 },
    front: undefined,
    lift: 4,
  });
  session.loadStructure(clipboard, undefined);
  const flow = session.flow;
  expect(
    new LiftPlacement(repo, memory, feedback).execute({ playerId, delta: 1 }),
  ).toBe("ignored");
  expect(session.clipboard).toBe(clipboard);
  expect(session.flow).toBe(flow);
  expect(memory.placementOf).not.toHaveBeenCalled();
  expect(memory.remember).not.toHaveBeenCalled();
  expect(feedback.messages).toEqual([{ message: "structureReading" }]);
});
