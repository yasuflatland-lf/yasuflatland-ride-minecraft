import * as fc from "fast-check";
import { expect, it } from "vitest";
import type { MenuChoices } from "../../../src/application/build/menuChoices";
import { cellBox } from "../../../src/domain/build/box";
import { borrowedClipboard } from "../../../src/domain/build/clipboard/clipboard";
import {
  buildMenu,
  contentsMenu,
  shapeMenu,
} from "../../../src/domain/build/flow/menu";
import type { BuildFlow } from "../../../src/domain/build/flow/state";
import { backToAiming } from "../../../src/domain/build/flow/stepBack";
import { selectionOf } from "../../../src/domain/build/selection";
import type { BuildSession } from "../../../src/domain/build/session";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import {
  holdClipboard,
  structureClipboard,
} from "../../support/buildClipboard";
import {
  enterHeightStep,
  enterStairContents,
  enterTerrainConfirm,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { overworld } from "./fakes";
import {
  from,
  playerId,
  setupMenuChoices,
  stone,
  to,
} from "./fakes/menuChoices";

const cell = fc.record({
  x: fc.integer({ min: -20, max: 20 }),
  y: fc.integer({ min: 0, max: 319 }),
  z: fc.integer({ min: -20, max: 20 }),
});

const command = { playerId };
const tick = 17;
const shapeRoutes = {
  fill: ["confirmShape", { playerId, style: "fill" }],
  frame: ["confirmShape", { playerId, style: "frame" }],
  faces: ["confirmShape", { playerId, style: "faces" }],
  walls: ["confirmShape", { playerId, style: "walls" }],
  gable: ["chooseHeighted", { playerId, kind: "gable" }],
  hip: ["chooseHeighted", { playerId, kind: "hip" }],
  cylinder: ["chooseHeighted", { playerId, kind: "cylinder" }],
  sphere: ["chooseHeighted", { playerId, kind: "sphere" }],
  cube: ["chooseHeighted", { playerId, kind: "cube" }],
  sideCylinder: ["chooseSideCylinder", command],
  stairs: ["chooseStairs", { playerId, op: "stairs" }],
  terrace: ["chooseStairs", { playerId, op: "terrace" }],
  copy: ["chooseBoxStep", { playerId, kind: "copy" }],
  cut: ["chooseBoxStep", { playerId, kind: "cut" }],
  removeAbove: ["chooseTerrain", { playerId, op: "removeAbove" }],
  fillBelow: ["chooseTerrain", { playerId, op: "fillBelow" }],
  buildShape: undefined,
  back: undefined,
  adjustHeight: undefined,
  cancel: ["clear", command],
} as const;
const contentsRoutes = {
  fill: ["confirmHeighted", { playerId, fill: "fill" }],
  hollow: ["confirmHeighted", { playerId, fill: "hollow" }],
  tube: ["confirmHeighted", { playerId, fill: "tube" }],
  cancel: undefined,
} as const;
const stairRoutes = {
  passage: ["confirmStairs", { playerId, contents: "passage" }],
  fillBelow: ["confirmStairs", { playerId, contents: "fillBelow" }],
  stepsOnly: ["confirmStairs", { playerId, contents: "stepsOnly" }],
  cancel: undefined,
} as const;
const terraceRoutes = {
  confirm: ["confirmTerrace", command],
  cancel: undefined,
} as const;
const terrainRoutes = {
  confirm: ["confirmTerrain", command],
  cancel: undefined,
} as const;

function select(
  session: BuildSession,
  start = from,
  end = to,
  level: "root" | "build" = "root",
) {
  session.clearSelection();
  selectBetween(session, {
    dimensionId: overworld,
    from: start,
    to: end,
    material: stone,
  });
  if (level === "build") session.openBuildMenu();
  const flow = session.flow;
  if (flow.kind !== "selected") throw new Error("Expected selected flow");
  return flow;
}

function expectDispatch(
  prepare: (session: BuildSession) => void,
  method: Exclude<
    Extract<keyof MenuChoices, `choose${string}`>,
    "chooseStructure" | "choosePlacer"
  >,
  entries: string[] | ((flow: BuildFlow) => string[]),
  routes: Record<
    string,
    | readonly [keyof ReturnType<typeof setupMenuChoices>["cases"], object]
    | undefined
  >,
) {
  for (const [id, expected] of Object.entries({
    ...routes,
    invalid: undefined,
  })) {
    const { session, cases, choices } = setupMenuChoices();
    prepare(session);
    const flow = session.flow;
    const offered = typeof entries === "function" ? entries(flow) : entries;
    expect(Object.keys(routes)).toEqual(expect.arrayContaining(offered));
    const available = offered.includes(id);
    expect(choices[method](playerId, id, tick), id).toBe(available);
    const calls = Object.entries(cases).flatMap(([action, useCase]) => {
      return useCase.execute.mock.calls.map((args) => [action, ...args]);
    });
    expect(calls, id).toEqual(available && expected ? [expected] : []);
    if (!available) expect(session.flow).toBe(flow);
    else if (id === "cancel" && method !== "chooseShape")
      expect(session.flow).toEqual(backToAiming(flow));
  }
}

it("dispatches only entries offered by the current flow, including stale choices", async () => {
  const span = fc.integer({ min: -2, max: 2 });
  await fc.assert(
    fc.property(
      cell,
      span,
      span,
      span,
      fc.constantFrom("root", "build"),
      (start, dx, dy, dz, level) => {
        const prepare = (session: BuildSession) =>
          select(
            session,
            cellOf(start),
            cellOf({ x: start.x + dx, y: start.y + dy, z: start.z + dz }),
            level,
          );
        expectDispatch(
          prepare,
          "chooseShape",
          (flow) =>
            [...shapeMenu(flow), ...buildMenu(flow)].map(({ id }) => id),
          shapeRoutes,
        );
        expectDispatch(prepare, "chooseContents", [], contentsRoutes);
      },
    ),
  );
  expectDispatch(
    (session) => session.clearSelection(),
    "chooseShape",
    [],
    shapeRoutes,
  );
});

it.each([
  ["box", cellOf({ ...to, y: from.y + 1 })],
  ["line", cellOf({ ...from, x: from.x + 3 })],
] as const)(
  "dispatches root Fill and rejects Place for a %s",
  (_shape, end) => {
    const { session, cases, choices } = setupMenuChoices();
    select(session, from, end);
    expect(choices.chooseShape(playerId, "place", tick)).toBe(false);
    expect(cases.confirmShape.execute).not.toHaveBeenCalled();
    expect(choices.chooseShape(playerId, "fill", tick)).toBe(true);
    expect(cases.confirmShape.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
      style: "fill",
    });
  },
);

it("dispatches only contents offered for the selected shape", () => {
  for (const kind of ["hip", "cube"] as const) {
    expectDispatch(
      (session) => {
        select(session);
        enterHeightStep(session, kind);
      },
      "chooseContents",
      (flow) => contentsMenu(flow).map(({ id }) => id),
      contentsRoutes,
    );
  }
});

it("dispatches stair and terrace choices only for the matching fixed goal", async () => {
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 5 }),
      fc.constantFrom("stairs", "terrace"),
      fc.boolean(),
      (width, op, fixed) => {
        const prepare = (session: BuildSession) => {
          select(session, from, cellOf({ ...from, x: width - 1 }));
          if (fixed)
            enterStairContents(session, op, cellOf({ x: 0, y: 62, z: 4 }));
          else expect(session.chooseStairs(op)).toBeUndefined();
        };
        expectDispatch(
          prepare,
          "chooseStairContents",
          fixed && op === "stairs"
            ? ["passage", "fillBelow", "stepsOnly", "cancel"]
            : [],
          { ...stairRoutes, confirm: undefined },
        );
        expectDispatch(
          prepare,
          "chooseTerrace",
          fixed && op === "terrace" ? ["confirm", "cancel"] : [],
          { ...terraceRoutes, passage: undefined },
        );
      },
    ),
  );
});

it("validates utility availability before dispatching", async () => {
  await fc.assert(
    fc.property(
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      (confirmed, clipboard, history) => {
        const { session, cases, choices } = setupMenuChoices();
        session.clearSelection();
        const box = cellBox(from, to);
        if (confirmed) session.confirmBox(selectionOf(overworld, box, stone));
        if (clipboard)
          holdClipboard(
            session,
            structureClipboard(box, () => stone),
          );
        if (history)
          session.finishEdit(
            {
              dimensionId: overworld,
              changes: [{ cell: from, before: stone, after: stone }],
            },
            "undoable",
          );
        for (const [id, offered] of [
          ["copy", confirmed],
          ["undo", history],
          ["clear", confirmed],
        ] as const) {
          expect(choices.chooseUtility(playerId, id)).toBe(offered);
          if (offered)
            expect(cases[id].execute).toHaveBeenCalledExactlyOnceWith({
              playerId,
            });
          else expect(cases[id].execute).not.toHaveBeenCalled();
        }
      },
    ),
  );
});

it("ends paste aiming and clears the clipboard and confirmed box", () => {
  const { session, choices, cases } = setupMenuChoices();
  for (const kind of ["idle", "point1", "selected", "heightStep"] as const) {
    session.clearSelection();
    if (kind === "point1")
      startAt(session, { dimensionId: overworld, cell: from, material: stone });
    if (kind === "selected" || kind === "heightStep") select(session);
    if (kind === "heightStep") enterHeightStep(session, "hip");
    expect(session.flow.kind).toBe(kind);
    expect(choices.choosePaste(playerId, "endPaste")).toBe(false);
  }
  expect(cases.endPasting.execute).not.toHaveBeenCalled();
  session.completeCopy(
    selectionOf(overworld, cellBox(from, to), stone),
    structureClipboard(cellBox(from, to), () => stone),
  );
  expect(choices.choosePaste(playerId, "endPaste")).toBe(true);
  expect(cases.endPasting.execute).toHaveBeenCalledExactlyOnceWith(playerId);
  expect(session.flow.kind).toBe("idle");
  expect(session.clipboard).toBeUndefined();
  expect(session.confirmedBox).toBeUndefined();
  expect(choices.chooseUtility(playerId, "paste")).toBe(false);
  expect(choices.choosePaste(playerId, "endPaste")).toBe(false);
});

it("offers terrain entries only during the confirmation", () => {
  expectDispatch(
    (session) => select(session),
    "chooseTerrain",
    [],
    terrainRoutes,
  );
  expectDispatch(
    (session) => {
      select(session);
      enterTerrainConfirm(session, "removeAbove");
    },
    "chooseTerrain",
    ["confirm", "cancel"],
    terrainRoutes,
  );
});

it("ignores responses for players without a session", () => {
  const { choices, repo, refresh } = setupMenuChoices();
  const absent = asPlayerId("absent");
  expect(choices.openShapeMenu(absent, tick)).toEqual([]);
  expect(choices.chooseShape(absent, "cut", tick)).toBe(false);
  expect(choices.chooseContents(absent, "fill")).toBe(false);
  expect(choices.chooseStairContents(absent, "passage")).toBe(false);
  expect(choices.chooseTerrace(absent, "confirm")).toBe(false);
  expect(choices.chooseTerrain(absent, "confirm")).toBe(false);
  expect(choices.chooseUtility(absent, "clear")).toBe(false);
  expect(choices.choosePaste(absent, "endPaste")).toBe(false);
  expect(choices.choosePaste(absent, "newCopy")).toBe(false);
  expect(repo.get(absent)).toBeUndefined();
  expect(refresh).not.toHaveBeenCalled();
});

it("dispatches each offered paste entry exactly once and ignores all unoffered ids", async () => {
  await fc.assert(
    fc.property(
      fc.boolean(),
      fc.boolean(),
      fc.oneof(
        fc.constantFrom(
          "undo",
          "endPaste",
          "copy",
          "paste",
          "cancel",
          "endPasting",
          "newCopy",
        ),
        fc.option(fc.string(), { nil: undefined }),
      ),
      (history, aiming, entryId) => {
        const { session, choices, cases } = setupMenuChoices();
        session.clearSelection();
        if (aiming) {
          const box = cellBox(from, to);
          session.completeCopy(
            selectionOf(overworld, box, stone),
            structureClipboard(box, () => stone),
          );
        }
        if (history)
          session.finishEdit(
            {
              dimensionId: overworld,
              changes: [{ cell: from, before: stone, after: stone }],
            },
            "undoable",
          );
        const offered =
          aiming &&
          (entryId === "newCopy" ||
            entryId === "endPaste" ||
            entryId === "cancel");
        expect(choices.choosePaste(playerId, entryId)).toBe(offered);
        for (const useCase of Object.values(cases)) {
          expect(useCase.execute.mock.calls).toEqual(
            offered && entryId === "endPaste" && useCase === cases.endPasting
              ? [[playerId]]
              : [],
          );
        }
        expect(session.flow.kind).toBe(
          aiming && entryId !== "newCopy" && entryId !== "endPaste"
            ? "pasteAim"
            : "idle",
        );
      },
    ),
  );
});

it("refreshes the preview at the current tick after changing menu levels", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: -100, max: 100 }), (x) => {
      const { session, choices, refresh } = setupMenuChoices();
      const initial = select(
        session,
        cellOf({ ...from, x }),
        cellOf({ ...to, x: x + 3 }),
      );
      const levels: unknown[] = [];
      refresh.mockImplementation(() => {
        levels.push(session.flow.kind === "selected" && session.flow.menuLevel);
      });
      expect(choices.chooseShape(playerId, "buildShape", tick)).toBe(true);
      expect(session.flow).toEqual({ ...initial, menuLevel: "build" });
      expect(choices.chooseShape(playerId, "back", tick)).toBe(true);
      expect(session.flow).toEqual(initial);
      expect(levels).toEqual(["build", "root"]);
      expect(refresh.mock.calls).toEqual([
        [playerId, tick],
        [playerId, tick],
      ]);
      expect(session.hasHistory).toBe(false);
      expect(session.clipboard).toBeUndefined();
    }),
  );
});

it("reopens height aiming from the selected height and reports the change once", async () => {
  await fc.assert(
    fc.property(fc.integer({ min: 1, max: 40 }), (height) => {
      const { session, choices, feedback } = setupMenuChoices();
      const initial = select(
        session,
        from,
        cellOf({ ...to, y: from.y + height - 1 }),
      );
      choices.openShapeMenu(playerId, tick);
      expect(choices.chooseShape(playerId, "adjustHeight", tick)).toBe(true);
      expect(choices.chooseShape(playerId, "adjustHeight", tick)).toBe(false);
      expect(feedback.messages).toEqual([{ message: "heightAim" }]);
      const flow = session.flow;
      if (flow.kind !== "baseHeight") throw new Error("Expected live height");
      expect(flow.liveHeight).toBe(height);
      expect(flow.baseBox.max.y).toBe(from.y);
      expect(session.confirmLiveHeight()).toBe(true);
      const { freshEnd: _, ...expected } = initial;
      expect(session.flow).toEqual(expected);
    }),
  );
});

it.each(["loaded", "notFound", "busy"] as const)(
  "refreshes only on successful structure load (%s)",
  (result) => {
    const { choices, cases, refresh } = setupMenuChoices();
    cases.loadStructure.execute.mockReturnValue(result);
    expect(choices.chooseStructure(playerId, "house", true)).toBe(
      result === "loaded",
    );
    expect(cases.loadStructure.execute).toHaveBeenCalledWith({
      playerId,
      name: "house",
      typed: true,
    });
    expect(refresh).toHaveBeenCalledTimes(result === "loaded" ? 1 : 0);
  },
);

it.each([
  ["raise", "reopen", 1],
  ["lower", "reopen", -1],
  ["chooseStructure", "pickStructure", 0],
  ["endPaste", "done", 0],
  ["cancel", "done", 0],
  [undefined, "done", 0],
  ["newCopy", false, 0],
] as const)(
  "dispatches placer entry %s only while aiming a borrowed structure",
  (entry, result, delta) => {
    const { session, choices, cases, refresh } = setupMenuChoices();
    expect(choices.choosePlacer(playerId, entry)).toBe(false);
    const box = cellBox(from, to);
    session.completeCopy(
      selectionOf(overworld, box, stone),
      structureClipboard(box),
    );
    expect(choices.choosePlacer(playerId, entry)).toBe(false);
    session.loadStructure(
      borrowedClipboard({
        name: structureHandle("pack:a"),
        size: { x: 1, y: 2, z: 3 },
        front: "south",
        lift: 4,
      }),
    );
    for (const id of ["newCopy", "endPaste", "cancel"])
      expect(choices.choosePaste(playerId, id)).toBe(false);
    expect(choices.choosePlacer(playerId, entry)).toBe(result);
    expect(cases.liftPlacement.execute.mock.calls).toEqual(
      delta ? [[{ playerId, delta }]] : [],
    );
    expect(refresh.mock.calls).toEqual(delta ? [[playerId]] : []);
    expect(cases.endPasting.execute.mock.calls).toEqual(
      entry === "endPaste" ? [[playerId]] : [],
    );
    expect(session.flow.kind).toBe(entry === "endPaste" ? "idle" : "pasteAim");
  },
);
