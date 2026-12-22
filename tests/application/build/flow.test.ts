import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { ClearSelection } from "../../../src/application/build/clearSelection";
import { ConfirmShape } from "../../../src/application/build/confirmShape";
import { CopyBox } from "../../../src/application/build/copyBox";
import { CopySelection } from "../../../src/application/build/copySelection";
import { EditJobs } from "../../../src/application/build/editJobs";
import { SetPoint } from "../../../src/application/build/setPoint";
import { TapAir } from "../../../src/application/build/tapAir";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { boxOf } from "../../../src/domain/build/box";
import { takesPointTap } from "../../../src/domain/build/flow/heightFlow";
import { selectionOf } from "../../../src/domain/build/selection";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { type Cell, cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { structureClipboard } from "../../support/buildClipboard";
import { tappedSelection } from "../../support/buildSelection";
import {
  enterHeightStep,
  enterStairContents,
  enterTerrainConfirm,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import {
  cellKey,
  FakeBuildPlayers,
  FakeFeedback,
  FakeSessions,
  FakeWorld,
  nether,
  overworld,
} from "./fakes";
import { FakeStructureStore } from "./fakes/structureStore";

const playerId = asPlayerId("alex");
const from = cellOf({ x: 0, y: 64, z: 0 });
const to = cellOf({ x: 2, y: 64, z: 2 });
const stone = blockStateOf("minecraft:stone", { variant: "granite" });
const dirt = blockStateOf("minecraft:dirt");
function oversizedSelection(
  session: ReturnType<typeof setup>["session"],
  to: Cell,
) {
  selectBetween(session, { from, to, dimensionId: overworld, material: stone });
  session.replaceSelection(
    selectionOf(overworld, boxOf(from, to), stone),
    { from, to },
    OVERWORLD_RANGE,
  );
}

function setup() {
  const repo = new FakeSessions();
  const world = new FakeWorld();
  const feedback = new FakeFeedback();
  const jobs = new EditJobs(
    repo,
    world,
    feedback,
    { warn: () => {} },
    new FakeBuildPlayers(),
  );
  const session = repo.getOrCreate(playerId);
  const point = new SetPoint(repo, world, feedback);
  const air = new TapAir(repo, feedback, world);
  const confirm = new ConfirmShape(repo, feedback, jobs);
  const copy = new CopySelection(
    repo,
    new CopyBox(repo, new FakeStructureStore(), feedback),
    feedback,
    { facingOf: () => "east" },
  );
  const endpoint = () => {
    session.clearSelection();
    return selectBetween(session, {
      from,
      to,
      dimensionId: overworld,
      material: stone,
    });
  };
  return {
    repo,
    world,
    feedback,
    jobs,
    session,
    point,
    air,
    confirm,
    copy,
    endpoint,
  };
}

it("changes the flow and reports only accepted point taps or material refusals", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(overworld, nether),
      fc.boolean(),
      (dimensionId, usable) => {
        for (const kind of [
          "idle",
          "point1",
          "baseHeight",
          "heightStep",
          "stairAim",
          "stairContents",
          "terrainConfirm",
          "selected",
          "pasteAim",
        ] as const) {
          const { session, world, point, feedback } = setup();
          const corners = {
            from,
            to: cellOf({ ...from, x: from.x + 1, z: from.z + 1 }),
            dimensionId: overworld,
            material: stone,
          };
          if (kind === "point1" || kind === "baseHeight")
            startAt(session, {
              dimensionId: overworld,
              cell: from,
              material: stone,
            });
          if (kind === "baseHeight")
            session.tapAir(corners.to, OVERWORLD_RANGE);
          if (
            kind === "heightStep" ||
            kind === "terrainConfirm" ||
            kind === "selected"
          )
            selectBetween(session, corners);
          if (kind === "heightStep") enterHeightStep(session, "hip");
          if (kind === "terrainConfirm")
            enterTerrainConfirm(session, "fillBelow");
          if (kind === "stairAim" || kind === "stairContents") {
            selectBetween(session, {
              ...corners,
              to: cellOf({ ...from, x: from.x + 1 }),
            });
            if (kind === "stairAim") session.chooseStairs("stairs");
            else
              enterStairContents(
                session,
                "stairs",
                cellOf({ ...from, y: from.y + 1, z: from.z - 1 }),
              );
          }
          if (kind === "pasteAim")
            session.completeCopy(
              selectionOf(overworld, boxOf(from, to), stone),
              structureClipboard(boxOf(from, to), () => stone),
            );
          expect(session.flow.kind).toBe(kind);
          world.put(to, usable ? dirt : blockStateOf("minecraft:water"));
          const before = session.flow;
          point.execute({ playerId, dimensionId, cell: to });

          if (!takesPointTap(before)) {
            expect(session.flow).toBe(before);
            expect(feedback.messages).toHaveLength(0);
            continue;
          }
          const endpoint =
            before.kind === "point1" && dimensionId === overworld;
          const refused = !endpoint && !usable;
          expect(session.flow === before).toBe(refused);
          expect(feedback.messages).toHaveLength(1);
          expect(feedback.messages[0]?.message).toBe(
            refused ? "materialRefused" : endpoint ? "heightAim" : "pointSet",
          );
        }
      },
    ),
  );
});

it("samples material only for a new point 1, clears the confirmed box", () => {
  const e = setup();
  e.session.confirmBox(selectionOf(overworld, boxOf(from, to), stone));
  e.world.put(from, stone);
  const material = vi.spyOn(e.world, "stateAt");
  e.point.execute({ playerId, dimensionId: overworld, cell: from });
  expect(e.session.confirmedBox).toBeUndefined();
  expect(e.session.flow).toEqual({
    kind: "point1",
    start: { dimensionId: overworld, cell: from, material: stone },
  });
  e.point.execute({ playerId, dimensionId: overworld, cell: to });
  e.point.execute({ playerId, dimensionId: overworld, cell: to });
  expect(material).toHaveBeenCalledTimes(1);
  expect(e.session.flow.kind).toBe("baseHeight");
  e.session.confirmLiveHeight();
  expect(e.session.flow).toEqual({
    kind: "selected",
    menuLevel: "root",
    ...tappedSelection(
      selectionOf(overworld, boxOf(from, to), stone),
      from,
      to,
    ),
  });
  expect(e.feedback.messages).toEqual([
    { message: "pointSet", count: undefined },
    { message: "heightAim" },
  ]);
  e.session.clearSelection();
  e.world.put(to, dirt);
  e.point.execute({ playerId, dimensionId: nether, cell: to });
  expect(e.session.flow).toEqual({
    kind: "point1",
    start: { dimensionId: nether, cell: to, material: dirt },
  });
  expect(material).toHaveBeenCalledTimes(2);
});

it("material refusal changes neither the flow nor the confirmed box", () => {
  for (const state of [
    undefined,
    blockStateOf("minecraft:air"),
    blockStateOf("minecraft:water"),
    blockStateOf("minecraft:chest"),
  ]) {
    const e = setup();
    e.session.confirmBox(selectionOf(overworld, boxOf(from, to), stone));
    if (state) e.world.put(from, state);
    else e.world.unreadableCells.add(cellKey(from));
    const box = e.session.confirmedBox;
    e.point.execute({ playerId, dimensionId: overworld, cell: from });
    expect(e.session.flow).toEqual({ kind: "idle" });
    expect(e.session.confirmedBox).toBe(box);
    e.endpoint();
    const flow = e.session.flow;
    e.point.execute({ playerId, dimensionId: nether, cell: from });
    expect(e.session.flow).toBe(flow);
    expect(e.feedback.messages.at(-1)?.message).toBe("materialRefused");
  }
});

it("air taps require a valid endpoint and preserve the fixed selection", () => {
  const e = setup();
  e.air.execute({ playerId, end: to });
  expect(e.session.flow.kind).toBe("idle");
  startAt(e.session, { dimensionId: overworld, cell: from, material: stone });
  const first = e.session.flow;
  e.air.execute({ playerId });
  expect(e.session.flow).toBe(first);
  e.air.execute({ playerId, end: to });
  expect(e.session.flow.kind).toBe("baseHeight");
  e.air.execute({ playerId, end: to });
  expect(e.feedback.messages).toEqual([{ message: "heightAim" }]);
  e.session.confirmLiveHeight();
  expect(e.feedback.messages.at(-1)).toEqual({ message: "heightAim" });
  const selected = e.session.flow;
  e.air.execute({ playerId, end: cellOf({ ...to, x: 3 }) });
  expect(e.session.flow).toBe(selected);
  expect(e.feedback.messages).toHaveLength(1);
});

it.each(["block", "air"] as const)(
  "selects a line by %s without a height hint",
  (route) => {
    const e = setup();
    e.world.put(from, stone);
    e.point.execute({ playerId, dimensionId: overworld, cell: from });
    const end = cellOf({ ...from, x: 2 });
    if (route === "air") e.air.execute({ playerId, end });
    else e.point.execute({ playerId, dimensionId: overworld, cell: end });
    expect(e.session.flow.kind).toBe("selected");
    expect(e.feedback.messages).toEqual([
      { message: "pointSet" },
      { message: "endSet", count: 3 },
    ]);
  },
);

it("confirms the chosen shape with the captured material, keeping its box selected and available for Copy", () => {
  const e = setup();
  e.endpoint();
  e.confirm.execute({ playerId, style: "frame" });
  expect(e.session.flow.kind).toBe("selected");
  expect(e.session.confirmedBox).toEqual({
    material: stone,
    dimensionId: overworld,
    box: boxOf(from, to),
  });
  expect(e.session.isEditing).toBe(true);
  e.jobs.step();
  expect(e.world.writes).toBe(8);
  expect(e.world.stateAt(overworld, from)).toEqual(stone);
  expect(
    e.world.stateAt(overworld, cellOf({ x: 1, y: 64, z: 1 }))?.typeId,
  ).toBe("minecraft:air");
  e.copy.execute({ playerId });
  expect(e.session.clipboard?.blockCount).toBe(9);
  expect(e.session.clipboard?.contents.kind).toBe("structure");
});

it("refuses oversized shapes with their count, unsupported styles, and busy jobs without changing the flow", () => {
  const e = setup();
  const end = cellOf({ x: 100, y: 164, z: 100 });
  oversizedSelection(e.session, end);
  const huge = e.session.flow;
  e.confirm.execute({ playerId, style: "fill" });
  expect(e.feedback.messages.at(-1)).toEqual({
    message: "tooLarge",
    count: 101 ** 3,
  });
  expect(e.session.flow).toBe(huge);
  expect(e.session.isEditing).toBe(false);
  e.endpoint();
  const flow = e.session.flow;
  e.confirm.execute({ playerId, style: "walls" });
  expect(e.session.flow).toBe(flow);
  expect(e.session.isEditing).toBe(false);
  e.session.beginEdit();
  e.confirm.execute({ playerId, style: "fill" });
  expect(e.feedback.messages.at(-1)?.message).toBe("busy");
  expect(e.session.flow).toBe(flow);
  expect(e.session.confirmedBox).toBeUndefined();
});

it("applies the limit to the chosen style rather than the bounding volume", () => {
  const e = setup();
  const end = cellOf({ x: 49, y: 113, z: 49 });
  oversizedSelection(e.session, end);
  e.confirm.execute({ playerId, style: "faces" });
  expect(e.session.isEditing).toBe(true);
  expect(e.session.flow.kind).toBe("selected");
});

it("Cancellation and returning to aiming preserve the confirmed box until Clear", () => {
  const e = setup();
  e.session.confirmBox(
    selectionOf(nether, boxOf(from, to), stone),
    "selected",
    { from, to },
  );
  e.session.replaceSelection(
    selectionOf(overworld, boxOf(from, to), stone),
    { from, to },
    OVERWORLD_RANGE,
  );
  const box = e.session.confirmedBox;
  enterTerrainConfirm(e.session, "removeAbove");
  e.session.backToAiming();
  expect(e.session.flow).toEqual({
    kind: "point1",
    start: { dimensionId: overworld, cell: from, material: stone },
  });
  expect(e.session.stepBack()).toBe("start");
  expect(e.session.flow.kind).toBe("idle");
  expect(e.session.confirmedBox).toBe(box);
  const clip = structureClipboard(boxOf(from, to), () => stone);
  if (!box) throw new Error("Expected confirmed box");
  e.session.completeCopy(box, clip);
  e.session.confirmBox(box, "selected", { from, to });
  new ClearSelection(e.repo, e.feedback).execute({ playerId });
  expect(e.session.flow.kind).toBe("idle");
  expect(e.session.confirmedBox).toBeUndefined();
  expect(e.session.clipboard).toBe(clip);
});

it("Copy refuses an unconfirmed endpoint and enforces the confirmed copy limit", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(BUILD_SPEC.maxCopyVolume, BUILD_SPEC.maxCopyVolume + 1),
      (size) => {
        const e = setup();
        e.endpoint();
        e.copy.execute({ playerId });
        expect(e.feedback.messages.at(-1)?.message).toBe("noSelection");
        const box = boxOf(from, { ...from, x: size - 1 });
        e.session.confirmBox(selectionOf(overworld, box, stone));
        e.copy.execute({ playerId });
        if (size > BUILD_SPEC.maxCopyVolume) {
          expect(e.feedback.messages.at(-1)).toEqual({
            message: "tooLarge",
            count: size,
          });
          expect(e.session.clipboard).toBeUndefined();
        } else {
          expect(e.session.clipboard?.blockCount).toBe(size);
          expect(e.session.clipboard?.contents.kind).toBe("structure");
        }
      },
    ),
    { numRuns: 4 },
  );
});
