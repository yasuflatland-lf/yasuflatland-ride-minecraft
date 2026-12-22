import { expect, it, vi } from "vitest";
import { LiftPlacement } from "../../../src/application/build/liftPlacement";
import { AIR } from "../../../src/domain/build/blockState";
import { boxOf } from "../../../src/domain/build/box";
import { borrowedClipboard } from "../../../src/domain/build/clipboard/clipboard";
import { selectionOf } from "../../../src/domain/build/selection";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { structureClipboard } from "../../support/buildClipboard";
import { FakeSessions, nether } from "./fakes";

const playerId = asPlayerId("p");
it.each([1, -1] as const)(
  "remembers the front and lift after delta %i",
  (delta) => {
    const repo = new FakeSessions(),
      memory = { placementOf: vi.fn(), remember: vi.fn() };
    const name = structureHandle("mystructure:house");
    repo.getOrCreate(playerId).loadStructure(
      borrowedClipboard({
        name,
        size: { x: 2, y: 1, z: 1 },
        front: "west",
        lift: 4,
      }),
    );
    expect(new LiftPlacement(repo, memory).execute({ playerId, delta })).toBe(
      "lifted",
    );
    expect(memory.remember).toHaveBeenCalledWith(name, {
      front: "west",
      lift: 4 + delta,
    });
  },
);
it("ignores absent sessions and owned clipboards without accessing memory", () => {
  const repo = new FakeSessions(),
    memory = { placementOf: vi.fn(), remember: vi.fn() };
  const lift = new LiftPlacement(repo, memory);
  expect(lift.execute({ playerId, delta: 1 })).toBe("ignored");
  const cell = cellOf({ x: 0, y: 0, z: 0 }),
    box = boxOf(cell, cell);
  repo
    .getOrCreate(playerId)
    .completeCopy(selectionOf(nether, box, AIR), structureClipboard(box));
  expect(lift.execute({ playerId, delta: -1 })).toBe("ignored");
  expect(memory.remember).not.toHaveBeenCalled();
  expect(memory.placementOf).not.toHaveBeenCalled();
});
