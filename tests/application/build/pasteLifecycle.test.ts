import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import { EndPasting } from "../../../src/application/build/endPasting";
import { LeaveBuild } from "../../../src/application/build/leaveBuild";
import { PasteAt } from "../../../src/application/build/pasteAt";
import {
  type HeldBuildItem,
  UpdateBuildModes,
} from "../../../src/application/build/updateBuildModes";
import { AIR, blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { pasteTarget } from "../../../src/domain/build/clipboard/clipboard";
import { turnBetween } from "../../../src/domain/build/rotation/facing";
import { selectionOf } from "../../../src/domain/build/selection";
import { BUILD_SPEC } from "../../../src/domain/build/spec";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import {
  holdClipboard,
  structureClipboard,
} from "../../support/buildClipboard";
import {
  aimLiveHeight,
  enterHeightStep,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { undoRecord } from "../../support/undoRecord";
import {
  FakeBuildPlayers,
  FakeFeedback,
  FakeSessions,
  FakeTapTargets,
  FakeWorld,
  overworld,
} from "./fakes";
import { FakeStructureStore } from "./fakes/structureStore";

const playerId = asPlayerId("p");
const stone = blockStateOf("minecraft:stone");
const coordinate = fc.integer({ min: -100, max: 100 });
const cell = fc.record({ x: coordinate, y: coordinate, z: coordinate });
function setup() {
  const world = new FakeWorld();
  const feedback = new FakeFeedback();
  const structures = new FakeStructureStore(world);
  const repo = new FakeSessions(structures);
  const session = repo.getOrCreate(playerId);
  const at = cellOf({ x: 0, y: 0, z: 0 });
  holdClipboard(
    session,
    structureClipboard(cellBox(at, at), () => stone, structures),
  );
  expect(session.resumePasteAim()).toBe(true);
  const paste = new PasteAt(
    repo,
    world,
    feedback,
    structures,
    new FakeBuildPlayers(),
  );
  const target = (block: { x: number; y: number; z: number }) => {
    if (!session.clipboard) throw new Error("Expected clipboard");
    return pasteTarget(
      session.clipboard,
      cellOf(block),
      "up",
      turnBetween(session.clipboard.facing, "east"),
    );
  };
  return { repo, session, world, feedback, paste, target, structures };
}

it("leaves any flow after the exact grace delay and does not re-trigger", async () => {
  await fc.assert(
    fc.property(cell, fc.nat({ max: 30 }), (at, extraTicks) => {
      const corners = {
        dimensionId: overworld,
        from: cellOf(at),
        to: cellOf({ ...at, x: at.x + 2, z: at.z + 2 }),
        material: stone,
      };
      for (const kind of [
        "idle",
        "point1",
        "selected",
        "heightStep",
        "pasteAim",
      ] as const) {
        const e = setup();
        const leave = new LeaveBuild(e.repo, new FakeTapTargets());
        const execute = vi.spyOn(leave, "execute");
        const modes = new UpdateBuildModes(e.repo, leave);
        for (let i = 0; i < BUILD_SPEC.modeEnterTicks; i++)
          modes.execute([{ playerId, held: "wand" }]);
        e.session.confirmBox(
          selectionOf(overworld, cellBox(cellOf(at), cellOf(at)), stone),
        );
        if (kind === "point1")
          startAt(e.session, {
            dimensionId: overworld,
            cell: corners.from,
            material: stone,
          });
        if (kind === "selected" || kind === "heightStep")
          selectBetween(e.session, corners);
        if (kind === "heightStep") enterHeightStep(e.session, "gable");
        if (kind === "pasteAim") expect(e.session.resumePasteAim()).toBe(true);
        const flow = e.session.flow;
        const clipboard = e.session.clipboard;
        const box = e.session.confirmedBox;
        // A one-tick item flicker must keep the copy (ADR 0203, Decision 5).
        modes.execute([{ playerId, held: "none" }]);
        modes.execute([{ playerId, held: "wand" }]);
        expect(e.session.clipboard).toBe(clipboard);
        expect(e.session.confirmedBox).toBe(box);
        expect(e.session.flow).toBe(flow);
        for (let i = 0; i < BUILD_SPEC.modeLeaveTicks - 1; i++)
          modes.execute([{ playerId, held: "none" }]);
        expect(e.session.flow).toBe(flow);
        expect(e.session.clipboard).toBe(clipboard);
        expect(e.session.confirmedBox).toBe(box);
        expect(execute).not.toHaveBeenCalled();
        modes.execute([{ playerId, held: "none" }]);
        expect(e.session.flow).toEqual({ kind: "idle" });
        expect(e.session.clipboard).toBeUndefined();
        expect(e.session.confirmedBox).toBeUndefined();
        expect(e.session.isInBuildMode).toBe(false);
        const idle = e.session.flow;
        for (let i = 0; i < extraTicks + BUILD_SPEC.modeLeaveTicks; i++)
          modes.execute([{ playerId, held: "none" }]);
        expect(execute).toHaveBeenCalledExactlyOnceWith(playerId);
        expect(e.session.flow).toBe(idle);
        expect(e.session.isInBuildMode).toBe(false);
      }
    }),
  );
});

it("LeaveBuild twice has the same effect as once in every flow", async () => {
  await fc.assert(
    fc.property(cell, (at) => {
      const corners = {
        dimensionId: overworld,
        from: cellOf(at),
        to: cellOf({ ...at, x: at.x + 2, z: at.z + 2 }),
        material: stone,
      };
      for (const kind of [
        "idle",
        "point1",
        "selected",
        "heightStep",
        "pasteAim",
      ] as const) {
        const e = setup();
        e.session.confirmBox(
          selectionOf(overworld, cellBox(cellOf(at), cellOf(at)), stone),
        );
        if (kind === "point1")
          startAt(e.session, {
            dimensionId: overworld,
            cell: corners.from,
            material: stone,
          });
        if (kind === "selected" || kind === "heightStep")
          selectBetween(e.session, corners);
        if (kind === "heightStep") enterHeightStep(e.session, "hip");
        if (kind === "pasteAim") expect(e.session.resumePasteAim()).toBe(true);
        const leave = new LeaveBuild(e.repo, new FakeTapTargets());
        const end = vi.spyOn(e.session, "endPasting");
        leave.execute(playerId);
        const idle = e.session.flow;
        leave.execute(playerId);
        expect(e.session.flow).toBe(idle);
        expect(e.session.clipboard).toBeUndefined();
        expect(e.session.confirmedBox).toBeUndefined();
        expect(end).toHaveBeenCalledTimes(2);
      }
    }),
  );
});

it("EndPasting without a session does not create one", async () => {
  await fc.assert(
    fc.property(fc.string(), (id) => {
      const repo = new FakeSessions();
      const create = vi.spyOn(repo, "getOrCreate");
      const remove = vi.spyOn(repo, "remove");
      new EndPasting(repo).execute(asPlayerId(id));
      expect(repo.get(asPlayerId(id))).toBeUndefined();
      expect(create).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    }),
  );
});

it("EndPasting preserves the completed snapshot and older cell history", async () => {
  await fc.assert(
    fc.property(cell, (block) => {
      const e = setup();
      const older = {
        dimensionId: overworld,
        changes: [{ cell: cellOf(block), before: stone, after: AIR }],
      };
      e.session.finishEdit(older, "undoable");
      const target = e.target(block);
      e.paste.execute({ playerId, dimensionId: overworld, target });
      expect(e.session.isEditing).toBe(false);
      new EndPasting(e.repo).execute(playerId);
      expect(e.session.flow.kind).toBe("idle");
      expect(e.session.clipboard).toBeUndefined();
      expect(e.session.isEditing).toBe(false);
      expect(e.world.writes).toBe(1);
      expect(e.session.takeUndo()).toMatchObject({
        kind: "snapshot",
        snapshot: { dimensionId: overworld, box: target.box },
      });
      expect(undoRecord(e.session.takeUndo())).toBe(older);
      expect(undoRecord(e.session.takeUndo())).toBe("nothingToUndo");
      const start = vi.spyOn(e.structures, "place");
      e.paste.execute({
        playerId,
        dimensionId: overworld,
        target,
      });
      expect(start).not.toHaveBeenCalled();
      expect(e.world.writes).toBe(1);
    }),
  );
});

it("keeps build mode and the clipboard according to held items and paste aiming", async () => {
  await fc.assert(
    fc.property(
      fc.array(
        fc.record({
          held: fc.constantFrom(
            "wand" as const,
            "pasteRotate" as const,
            "pastePlace" as const,
            "placer" as const,
            "undo" as const,
            "none" as const,
          ),
          aiming: fc.boolean(),
        }),
        { maxLength: 100 },
      ),
      (steps) => {
        const e = setup();
        const modes = new UpdateBuildModes(
          e.repo,
          new LeaveBuild(e.repo, new FakeTapTargets()),
        );
        for (let i = 0; i < BUILD_SPEC.modeEnterTicks; i++)
          modes.execute([{ playerId, held: "wand" }]);
        const clipboard = e.session.clipboard;
        let releases = 0;
        for (const { held, aiming } of steps) {
          if (aiming) {
            if (e.session.flow.kind !== "pasteAim")
              expect(e.session.resumePasteAim()).toBe(true);
          } else e.session.clearSelection();
          releases =
            held === "wand" ||
            held === "undo" ||
            ((held === "pasteRotate" ||
              held === "pastePlace" ||
              held === "placer") &&
              aiming)
              ? 0
              : releases + 1;
          modes.execute([{ playerId, held }]);
          if (releases >= BUILD_SPEC.modeLeaveTicks) {
            expect(e.session.isInBuildMode).toBe(false);
            expect(e.session.clipboard).toBeUndefined();
            break;
          }
          expect(e.session.isInBuildMode).toBe(true);
          expect(e.session.clipboard).toBe(clipboard);
        }
      },
    ),
    {
      examples: [
        [
          Array.from({ length: BUILD_SPEC.modeLeaveTicks }, () => ({
            held: "pasteRotate" as const,
            aiming: false,
          })),
        ],
      ],
    },
  );
});

it("does not create a session or enter build mode with the placer, paste controls or undo alone", async () => {
  await fc.assert(
    fc.property(
      fc.array(
        fc.constantFrom(
          "pasteRotate" as const,
          "pastePlace" as const,
          "placer" as const,
          "undo" as const,
          "none" as const,
        ),
        {
          minLength: 1,
          maxLength: 100,
        },
      ),
      (items) => {
        const repo = new FakeSessions();
        const modes = new UpdateBuildModes(
          repo,
          new LeaveBuild(repo, new FakeTapTargets()),
        );
        for (const held of items) modes.execute([{ playerId, held }]);
        expect(repo.get(playerId)).toBeUndefined();
        expect(modes.isInBuildMode(playerId)).toBe(false);
      },
    ),
  );
});

it("leaves build mode after holding the placer with a selected box", () => {
  const repo = new FakeSessions();
  const modes = new UpdateBuildModes(
    repo,
    new LeaveBuild(repo, new FakeTapTargets()),
  );
  const session = repo.getOrCreate(playerId);
  selectBetween(session, {
    dimensionId: overworld,
    from: cellOf({ x: 0, y: 0, z: 0 }),
    to: cellOf({ x: 2, y: 0, z: 2 }),
    material: stone,
  });
  expect(session.flow.kind).toBe("selected");
  expect(session.isInBuildMode).toBe(true);
  for (let i = 0; i < BUILD_SPEC.modeLeaveTicks; i++) {
    modes.execute([{ playerId, held: "placer" }]);
    expect(session.isInBuildMode).toBe(i < BUILD_SPEC.modeLeaveTicks - 1);
  }
});

it("preserves aiming through held controls and leaves after consecutive empty ticks", async () => {
  await fc.assert(
    fc.property(
      fc.array(
        fc.constantFrom(
          "wand" as const,
          "pasteRotate" as const,
          "pastePlace" as const,
          "placer" as const,
          "undo" as const,
        ),
        {
          maxLength: 100,
        },
      ),
      fc.nat({ max: 20 }),
      (items, extra) => {
        const e = setup();
        const modes = new UpdateBuildModes(
          e.repo,
          new LeaveBuild(e.repo, new FakeTapTargets()),
        );
        for (let i = 1; i <= BUILD_SPEC.modeEnterTicks; i++) {
          modes.execute([{ playerId, held: "wand" }]);
          expect(modes.isInBuildMode(playerId)).toBe(true);
        }
        const clipboard = e.session.clipboard;
        for (const held of items) {
          modes.execute([{ playerId, held }]);
          expect(e.session.isInBuildMode).toBe(true);
          expect(e.session.clipboard).toBe(clipboard);
        }
        for (let i = 0; i < BUILD_SPEC.modeLeaveTicks + extra; i++) {
          modes.execute([{ playerId, held: "none" }]);
          expect(e.session.isInBuildMode).toBe(
            i < BUILD_SPEC.modeLeaveTicks - 1,
          );
          expect(e.session.clipboard).toBe(
            i < BUILD_SPEC.modeLeaveTicks - 1 ? clipboard : undefined,
          );
        }
      },
    ),
  );
});

it("holding Undo preserves build mode in idle and paste aiming sessions", async () => {
  await fc.assert(
    fc.property(
      fc.boolean(),
      fc.integer({ min: 1, max: 100 }),
      (aiming, count) => {
        const repo = aiming ? setup().repo : new FakeSessions();
        const session = repo.getOrCreate(playerId);
        const modes = new UpdateBuildModes(
          repo,
          new LeaveBuild(repo, new FakeTapTargets()),
        );
        for (let i = 0; i < count; i++)
          modes.execute([{ playerId, held: "undo" }]);
        expect(session.isInBuildMode).toBe(aiming);
      },
    ),
  );
});

it("retains the selection across build tool swaps and resets the leave grace", async () => {
  await fc.assert(
    fc.property(
      cell,
      cell,
      fc.array(
        fc.constantFrom<HeldBuildItem>(
          "wand",
          "pasteRotate",
          "pastePlace",
          "undo",
        ),
        {
          minLength: 1,
        },
      ),
      fc.boolean(),
      (a, b, tools, active) => {
        const repo = new FakeSessions();
        const modes = new UpdateBuildModes(
          repo,
          new LeaveBuild(repo, new FakeTapTargets()),
        );
        if (active) {
          for (let i = 0; i < BUILD_SPEC.modeEnterTicks; i++)
            modes.execute([{ playerId, held: "wand" }]);
        }
        const session = repo.getOrCreate(playerId);

        selectBetween(session, {
          from: cellOf(a),
          to: cellOf(b),
          dimensionId: overworld,
          material: stone,
        });
        const selection = session.flow;
        const tick = (held: HeldBuildItem) =>
          modes.execute([{ playerId, held }]);
        const almostLeave = () => {
          for (let i = 0; i < BUILD_SPEC.modeLeaveTicks - 1; i++) tick("none");
          expect(session.flow).toBe(selection);
        };
        for (const tool of tools) {
          almostLeave();
          for (let i = 0; i < BUILD_SPEC.modeLeaveTicks; i++) tick(tool);
          expect(session.flow).toBe(selection);
        }
        almostLeave();
        tick("none");
        expect(session.flow.kind).toBe("idle");
        expect(session.isInBuildMode).toBe(false);
      },
    ),
  );
});

it.each(["pasteRotate", "pastePlace", "placer"] as const)(
  "handles holding %s during live height",
  (held) => {
    const repo = new FakeSessions();
    const modes = new UpdateBuildModes(
      repo,
      new LeaveBuild(repo, new FakeTapTargets()),
    );
    const session = repo.getOrCreate(playerId);

    aimLiveHeight(session, {
      dimensionId: overworld,
      from: cellOf({ x: 0, y: 0, z: 0 }),
      to: cellOf({ x: 2, y: 0, z: 2 }),
      material: stone,
      height: 1,
    });
    for (let i = 0; i < BUILD_SPEC.modeLeaveTicks; i++)
      modes.execute([{ playerId, held }]);
    expect(session.flow.kind).toBe(
      held === "pasteRotate" ? "baseHeight" : "idle",
    );
  },
);
