import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { CopyBox } from "../../../src/application/build/copyBox";
import { EndBuildSession } from "../../../src/application/build/endBuildSession";
import { EndPasting } from "../../../src/application/build/endPasting";
import { HidePreview } from "../../../src/application/build/hidePreview";
import { PressGaps } from "../../../src/application/build/pressGaps";
import { AIR, blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { selectionOf } from "../../../src/domain/build/selection";
import { cellOf } from "../../../src/domain/shared/cells";
import { Debounces } from "../../../src/domain/shared/debounce";
import { asPlayerId, type PlayerId } from "../../../src/domain/shared/ids";
import { ticks } from "../../../src/domain/shared/ticks";
import { registerSessions } from "../../../src/infrastructure/build/bedrock/handlers/sessions";
import {
  FakeFeedback,
  FakeSessions,
  FakeTapTargets,
  overworld,
} from "../../application/build/fakes";
import { FakeStructureStore } from "./../../application/build/fakes/structureStore";
import {
  enterHeightStep,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { fakeBedrock, resetFakeBedrock } from "../../support/fakeBedrock";

const { events } = fakeBedrock;

vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
beforeEach(() => resetFakeBedrock());

// Kept separate so the death/dimension assumption can be reverted (ADR 0203, Decision 5).
it("discards the clipboard and confirmed box on death and dimension change in every flow", async () => {
  await fc.assert(
    fc.property(fc.string(), fc.integer({ min: -100, max: 100 }), (name, x) => {
      const id = asPlayerId(name);
      const at = cellOf({ x, y: 10, z: 0 });
      const stone = blockStateOf("minecraft:stone");
      const corners = {
        dimensionId: overworld,
        from: at,
        to: cellOf({ ...at, x: x + 2, z: 2 }),
        material: stone,
      };
      for (const kind of [
        "idle",
        "point1",
        "selected",
        "heightStep",
        "pasteAim",
      ] as const) {
        for (const event of ["dimension", "die"]) {
          const structures = new FakeStructureStore();
          const repo = new FakeSessions(structures);
          const session = repo.getOrCreate(id);
          const debounce = new Debounces<PlayerId>(ticks(10));
          const pasteDebounce = new Debounces<PlayerId>(ticks(10));
          const rotateDebounce = new Debounces<PlayerId>(ticks(7));
          const undoDebounce = new Debounces<PlayerId>(ticks(10));
          new CopyBox(repo, structures, new FakeFeedback()).execute({
            playerId: id,
            selection: selectionOf(overworld, cellBox(at, at), AIR),
            facing: "east",
          });
          session.finishEdit(
            {
              dimensionId: overworld,
              changes: [
                {
                  cell: at,
                  before: stone,
                  after: blockStateOf("minecraft:dirt"),
                },
              ],
            },
            "undoable",
          );
          if (kind !== "pasteAim") {
            if (kind === "idle")
              session.confirmBox(selectionOf(overworld, cellBox(at, at), AIR));
            else session.startNewCopy();
            if (kind === "point1")
              startAt(session, {
                dimensionId: overworld,
                cell: at,
                material: stone,
              });
            if (kind === "selected" || kind === "heightStep") {
              selectBetween(session, corners);
              if (kind === "heightStep") enterHeightStep(session, "hip");
            }
          }
          expect(session.flow.kind).toBe(kind);
          expect(debounce.press(id, 0)).toBe(true);
          expect(pasteDebounce.press(id, 0)).toBe(true);
          expect(rotateDebounce.press(id, 0)).toBe(true);
          expect(undoDebounce.press(id, 0)).toBe(true);
          events.clear();
          const hidePreview = { execute: vi.fn() };
          const stopTerrain = { execute: vi.fn() };
          registerSessions(
            new EndBuildSession(repo, hidePreview, new PressGaps()),
            new EndPasting(repo, hidePreview),
            stopTerrain,
            debounce,
            pasteDebounce,
            rotateDebounce,
            undoDebounce,
            vi.fn(),
          );
          events.fire(
            event === "dimension"
              ? "world.afterEvents.playerDimensionChange"
              : "world.afterEvents.entityDie",
            {
              player: { id },
              deadEntity: { id, typeId: "minecraft:player" },
            },
          );
          if (event === "dimension")
            expect(stopTerrain.execute).toHaveBeenCalledExactlyOnceWith({
              playerId: id,
              reason: "dimension",
            });
          else expect(stopTerrain.execute).not.toHaveBeenCalled();
          expect(hidePreview.execute).toHaveBeenCalledExactlyOnceWith(id);
          expect(session.flow).toEqual({ kind: "idle" });
          expect(session.clipboard).toBeUndefined();
          expect(structures.live.size).toBe(0);
          expect(session.confirmedBox).toBeUndefined();
          expect(repo.get(id)).toBe(session);
          expect(session.takeUndo()).toMatchObject({ kind: "cells" });
          expect(rotateDebounce.press(id, 0)).toBe(false);
          expect(undoDebounce.press(id, 0)).toBe(false);
          expect(debounce.press(id, 0)).toBe(false);
          expect(pasteDebounce.press(id, 0)).toBe(false);
        }
      }
    }),
  );
});

it("ignores non-player deaths and drops the session, history and all debounces on disconnect", () => {
  const structures = new FakeStructureStore();
  const repo = new FakeSessions(structures);
  const id = asPlayerId("p");
  const session = repo.getOrCreate(id);
  const debounce = new Debounces<PlayerId>(ticks(10));
  const pasteDebounce = new Debounces<PlayerId>(ticks(10));
  const rotateDebounce = new Debounces<PlayerId>(ticks(7));
  const undoDebounce = new Debounces<PlayerId>(ticks(10));
  const at = cellOf({ x: 0, y: 0, z: 0 });
  new CopyBox(repo, structures, new FakeFeedback()).execute({
    playerId: id,
    selection: selectionOf(overworld, cellBox(at, at), AIR),
    facing: "east",
  });
  const handle = structures.capture(overworld, cellBox(at, at), id, "exact");
  if (handle === "tooLarge" || handle === "unreadable") throw new Error(handle);
  session.recordSnapshot({
    dimensionId: overworld,
    box: cellBox(at, at),
    handle,
  });
  expect(structures.live.size).toBe(2);
  const clipboard = session.clipboard;
  session.startNewCopy();
  selectBetween(session, {
    dimensionId: overworld,
    from: at,
    to: at,
    material: blockStateOf("minecraft:stone"),
  });
  const targets = new FakeTapTargets();
  const hidePreview = new HidePreview([targets]);
  const hide = vi.spyOn(hidePreview, "execute");
  targets.show(id, { dimensionId: overworld, cell: at });
  const onPlayerLeave = vi.fn();
  const pressGaps = new PressGaps();
  pressGaps.note(id, 0);
  registerSessions(
    new EndBuildSession(repo, hidePreview, pressGaps),
    new EndPasting(repo, hidePreview),
    { execute: vi.fn() },
    debounce,
    pasteDebounce,
    rotateDebounce,
    undoDebounce,
    onPlayerLeave,
  );
  events.fire("world.afterEvents.entityDie", {
    deadEntity: { id, typeId: "minecraft:pig" },
  });
  expect(session.flow.kind).toBe("selected");
  expect(session.clipboard).toBe(clipboard);
  expect(debounce.press(id, 0)).toBe(true);
  expect(pasteDebounce.press(id, 0)).toBe(true);
  expect(rotateDebounce.press(id, 0)).toBe(true);
  expect(undoDebounce.press(id, 0)).toBe(true);
  events.fire("world.afterEvents.playerLeave", { playerId: id });
  expect(hide).toHaveBeenCalledExactlyOnceWith(id);
  expect(repo.get(id)).toBeUndefined();
  expect(targets.placements.has(id)).toBe(false);
  expect(pressGaps.note(id, 0)).toBe(Number.POSITIVE_INFINITY);
  expect(onPlayerLeave).toHaveBeenCalledExactlyOnceWith(id);
  expect(session.hasHistory).toBe(false);
  expect(structures.live.size).toBe(0);
  expect(debounce.press(id, 0)).toBe(true);
  expect(pasteDebounce.press(id, 0)).toBe(true);
  expect(rotateDebounce.press(id, 0)).toBe(true);
  expect(undoDebounce.press(id, 0)).toBe(true);
});
