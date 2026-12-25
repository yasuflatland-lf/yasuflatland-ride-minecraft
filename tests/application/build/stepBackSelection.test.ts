import { expect, it } from "vitest";
import { StepBackSelection } from "../../../src/application/build/stepBackSelection";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { cellOf } from "../../../src/domain/shared/cells";
import { NETHER_RANGE } from "../../helpers/buildHeightRange";
import { buildFixture } from "../../support/buildFixture";
import { startAt } from "../../support/buildSession";
import { playerId } from "../../support/buildValues";
import { type FakeSessions, nether } from "./fakes";
import { FakeStructureStore } from "./fakes/structureStore";

const start = cellOf({ x: 2, y: 60, z: 3 });
const markStart = (session: ReturnType<FakeSessions["getOrCreate"]>) =>
  startAt(session, {
    dimensionId: nether,
    cell: start,
    material: blockStateOf("minecraft:stone"),
  });

function setup() {
  const { repo, feedback } = buildFixture();
  repo.remove(playerId);
  return { repo, feedback, stepBack: new StepBackSelection(repo, feedback) };
}

it.each([
  ["baseHeight", { ...start, x: 5, z: 6 }],
  ["selected", { ...start, x: 5 }],
] as const)("clears the end of a fresh %s", (kind, end) => {
  const { repo, feedback, stepBack } = setup();
  const session = repo.getOrCreate(playerId);
  const point = markStart(session);
  session.tapAir(cellOf(end), NETHER_RANGE);
  const flow = session.flow;
  expect(flow.kind).toBe(kind);
  expect(stepBack.execute({ playerId })).toBe("stepped");
  expect(session.flow).toEqual(point);
  expect(feedback.messages).toEqual([
    { message: "endCleared", count: undefined },
  ]);
});

it("clears the start during a running edit and keeps all history entries", () => {
  const { repo, feedback, stepBack } = setup();
  const session = repo.getOrCreate(playerId);
  const structures = new FakeStructureStore();
  const box = cellBox(start, start);
  const capture = () => structures.capture(nether, box, playerId, "exact");
  const first = capture();
  const last = capture();
  if (
    first === "tooLarge" ||
    first === "unreadable" ||
    last === "tooLarge" ||
    last === "unreadable"
  )
    throw new Error("Expected snapshots");
  for (const handle of [first, last])
    session.recordSnapshot({ dimensionId: nether, box, handle });
  markStart(session);
  session.beginEdit();
  expect(stepBack.execute({ playerId })).toBe("stepped");
  expect(session.flow).toEqual({ kind: "idle" });
  expect(session.isEditing).toBe(true);
  expect(feedback.messages.at(-1)?.message).toBe("startCleared");
  session.clearHistory();
  expect(session.drainReleased()).toEqual([first, last]);
});

it("has no selection step for a missing or idle session", () => {
  const { repo, feedback, stepBack } = setup();
  expect(stepBack.execute({ playerId })).toBe("none");
  expect(repo.get(playerId)).toBeUndefined();
  const session = repo.getOrCreate(playerId);
  const idle = session.flow;
  expect(stepBack.execute({ playerId })).toBe("none");
  expect(session.flow).toBe(idle);
  expect(feedback.messages).toEqual([]);
});

it.each([
  { ...start, x: 5, z: 6 },
  { ...start, x: 5 },
])(
  "clears a fresh endpoint while an edit runs without consuming history: %j",
  (end) => {
    const { repo, feedback, stepBack } = setup();
    const session = repo.getOrCreate(playerId);
    const record = {
      dimensionId: nether,
      changes: [
        {
          cell: start,
          before: blockStateOf("minecraft:dirt"),
          after: blockStateOf("minecraft:stone"),
        },
      ],
    };
    session.finishEdit(record, "undoable");
    session.beginEdit();
    const point = markStart(session);
    session.tapAir(cellOf(end), NETHER_RANGE);
    expect(stepBack.execute({ playerId })).toBe("stepped");
    expect(session.flow).toEqual(point);
    expect(session.isEditing).toBe(true);
    expect(feedback.messages.at(-1)?.message).toBe("endCleared");
    session.finishEdit(record, "undo");
    expect(session.takeUndo()).toEqual({ kind: "cells", record });
    expect(session.takeUndo()).toBe("nothingToUndo");
  },
);
