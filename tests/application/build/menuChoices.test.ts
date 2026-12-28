import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import type { ListStructures } from "../../../src/application/build/listStructures";
import type { MenuChoices } from "../../../src/application/build/menuChoices";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { blockTapOf } from "../../../src/domain/build/blockTap";
import { cellBox } from "../../../src/domain/build/box";
import {
  borrowedClipboard,
  frontOf,
} from "../../../src/domain/build/clipboard/clipboard";
import {
  buildMenu,
  contentsMenu,
  shapeMenu,
  utilityMenu,
} from "../../../src/domain/build/flow/menu";
import type { BuildFlow } from "../../../src/domain/build/flow/state";
import { backToAiming } from "../../../src/domain/build/flow/stepBack";
import { selectionOf } from "../../../src/domain/build/selection";
import type { BuildSession } from "../../../src/domain/build/session";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { cell } from "../../support/arbitraries";
import {
  holdClipboard,
  structureClipboard,
} from "../../support/buildClipboard";
import {
  aimSelectedHeight,
  enterHeightStep,
  enterStairContents,
  enterTerrainConfirm,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { playerId, stone } from "../../support/buildValues";
import { cellKey, overworld } from "./fakes";
import { from, setupMenuChoices, to } from "./fakes/menuChoices";

const command = { playerId };
const tick = 17;
const shapeRoutes = {
  stopTerrain: ["stopTerrain", { playerId, reason: "menu" }],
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
    const tryChooseShape = vi.spyOn(choices, "tryChooseShape");
    const result = choices[method](playerId, id, tick);
    if (method === "chooseShape") {
      const next = session.flow;
      let step = "done";
      if (
        flow.kind === "selected" &&
        next.kind === "selected" &&
        next.menuLevel !== flow.menuLevel
      )
        step = next.menuLevel;
      if (available && next.kind === "terrainConfirm") step = "terrainConfirm";
      if (available && next.kind === "heightStep" && next.heightLocked)
        step = "contents";
      expect(result, id).toBe(step);
      expect(tryChooseShape, id).toHaveReturnedWith(
        available ? step : undefined,
      );
    } else {
      expect(result, id).toBe(available);
    }
    const calls = Object.entries(cases).flatMap(([action, useCase]) => {
      if (!("execute" in useCase)) return [];
      return useCase.execute.mock.calls.map((args) => [action, ...args]);
    });
    expect(calls, id).toEqual(available && expected ? [expected] : []);
    if (!available) expect(session.flow).toBe(flow);
    else if (id === "cancel" && method !== "chooseShape")
      expect(session.flow).toEqual(backToAiming(flow));
  }
}

it("dispatches only offered shape choices and follows the resulting flow", async () => {
  const span = fc.integer({ min: -2, max: 2 });
  await fc.assert(
    fc.property(
      cell,
      span,
      span,
      span,
      fc.constantFrom("root", "build"),
      fc.boolean(),
      (start, dx, dy, dz, level, shown) => {
        const prepare = (session: BuildSession) => {
          select(
            session,
            cellOf(start),
            cellOf({ x: start.x + dx, y: start.y + dy, z: start.z + dz }),
          );
          if (shown) session.openSelectionMenu();
          if (level === "build") session.openBuildMenu();
        };
        expectDispatch(
          prepare,
          "chooseShape",
          (flow) =>
            [...shapeMenu(flow, undefined), ...buildMenu(flow)].map(
              ({ id }) => id,
            ),
          shapeRoutes,
        );
        expectDispatch(prepare, "chooseContents", [], contentsRoutes);
      },
    ),
  );
});

it("routes Stop from both menus only while a terrain edit runs", () => {
  const { session, cases, choices } = setupMenuChoices();
  const flow = session.flow;
  session.beginEdit("terrain");
  expect(choices.openShapeMenu(playerId, tick)[0]?.id).toBe("stopTerrain");
  const opened = session.flow;
  expect(choices.tryChooseShape(playerId, "stopTerrain", tick)).toBe("done");
  expect(session.flow).toBe(opened);
  expect(choices.chooseUtility(playerId, "stopTerrain")).toBe(true);
  expect(cases.stopTerrain.execute.mock.calls).toEqual([
    [{ playerId, reason: "menu" }],
    [{ playerId, reason: "menu" }],
  ]);
  session.abortEdit();
  expect(choices.tryChooseShape(playerId, "stopTerrain", tick)).toBeUndefined();
  expect(choices.chooseUtility(playerId, "stopTerrain")).toBe(false);
  expect(cases.stopTerrain.execute).toHaveBeenCalledTimes(2);
  expect(session.flow.kind).toBe(flow.kind);
});

it("ends stale shape choices in every flow outside the selection menus", () => {
  const states = [
    (session: BuildSession) => session.clearSelection(),
    (session: BuildSession) => {
      session.clearSelection();
      startAt(session, { dimensionId: overworld, cell: from, material: stone });
    },
    (session: BuildSession) => aimSelectedHeight(session, 2),
    (session: BuildSession) => enterHeightStep(session, "hip"),
    (session: BuildSession) => enterHeightStep(session, "cube"),
    (session: BuildSession) => enterTerrainConfirm(session, "removeAbove"),
    (session: BuildSession) => {
      select(session, from, cellOf({ ...from, x: 2 }));
      session.chooseStairs("stairs");
    },
    (session: BuildSession) => {
      select(session, from, cellOf({ ...from, x: 2 }));
      enterStairContents(session, "terrace", cellOf({ ...from, y: 62, z: 4 }));
    },
    (session: BuildSession) => {
      const box = cellBox(from, to);
      session.completeCopy(
        selectionOf(overworld, box, stone),
        structureClipboard(box),
      );
    },
  ];
  for (const prepare of states)
    expectDispatch(prepare, "chooseShape", [], shapeRoutes);
});

it.each(["gable", "hip"] as const)(
  "opens contents for a locked stair %s and ends for live height",
  (kind) => {
    for (const material of [
      stone,
      blockStateOf("minecraft:oak_stairs", {
        weirdo_direction: 0,
        upside_down_bit: false,
      }),
    ]) {
      const { session, choices, cases } = setupMenuChoices();
      session.clearSelection();
      selectBetween(session, { dimensionId: overworld, from, to, material });
      session.openBuildMenu();
      const step = choices.chooseShape(playerId, kind, tick);
      expect(cases.chooseHeighted.execute).toHaveBeenCalledExactlyOnceWith({
        playerId,
        kind,
      });
      const locked = material !== stone;
      expect(session.flow).toMatchObject({
        kind: "heightStep",
        heightLocked: locked,
      });
      expect(step).toBe(locked ? "contents" : "done");
    }
  },
);

it.each([
  ["box", cellOf({ ...to, y: from.y + 1 })],
  ["line", cellOf({ ...from, x: from.x + 3 })],
] as const)(
  "dispatches root Fill and rejects Place for a %s",
  (_shape, end) => {
    const { session, cases, choices } = setupMenuChoices();
    select(session, from, end);
    expect(choices.chooseShape(playerId, "place", tick)).toBe("done");
    expect(cases.confirmShape.execute).not.toHaveBeenCalled();
    expect(choices.chooseShape(playerId, "fill", tick)).toBe("done");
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

it("keeps accepted stair and terrace flows and returns refusals to point 1", () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 8 }),
      fc.integer({ min: 1, max: 4 }),
      fc.constantFrom("passage", "fillBelow", "stepsOnly", "confirm"),
      fc.boolean(),
      (width, rise, id, accepted) => {
        const { session, cases, choices } = setupMenuChoices();
        select(session, from, cellOf({ ...from, x: width - 1 }));
        const terrace = id === "confirm";
        const flow = enterStairContents(
          session,
          terrace ? "terrace" : "stairs",
          cellOf({ ...from, y: from.y + rise, z: 4 }),
        );
        const method = terrace ? "chooseTerrace" : "chooseStairContents";
        const choose = vi.spyOn(choices, method);
        const back = vi.spyOn(session, "backToAiming");
        const confirm = terrace ? cases.confirmTerrace : cases.confirmStairs;
        if (accepted)
          confirm.execute.mockImplementation(() => session.clearSelection());
        expect(choices[method](playerId, id)).toBe(true);
        expect(choose).toHaveBeenCalledTimes(1);
        if (terrace)
          expect(cases.confirmTerrace.execute).toHaveBeenCalledExactlyOnceWith(
            command,
          );
        else
          expect(cases.confirmStairs.execute).toHaveBeenCalledExactlyOnceWith({
            playerId,
            contents: id,
          });
        if (accepted) {
          expect(session.flow.kind).toBe("idle");
          expect(back).not.toHaveBeenCalled();
        } else {
          expect(session.flow).toEqual({ kind: "point1", start: flow.start });
        }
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
        expect(choices.openUtility(playerId)).toBe("root");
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
        expect(choices.openUtility(playerId)).toEqual(utilityMenu(session));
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

it.each([
  ["fillBelow", -32, 64],
  ["removeAbove", 61, 127],
] as const)(
  "models %s using the two taps and the dimension range",
  (op, minY, maxY) => {
    const { session, world, choices, cases } = setupMenuChoices();
    world.heightRanges.set(overworld, { minY: -32, maxY: 127 });
    select(session, cellOf({ ...from, y: 64 }), to);
    enterTerrainConfirm(session, op);
    expect(choices.openTerrainConfirm(playerId)).toEqual({
      op,
      entries: [{ id: "confirm" }, { id: "cancel" }],
      sides: { x: 5, z: 7 },
      minY,
      maxY,
    });
    expect(cases.confirmTerrain.execute).not.toHaveBeenCalled();
  },
);

it.each([OVERWORLD_RANGE.maxY, 511, 127, 255])(
  "confirms Remove above without a form at the world top %i",
  (maxY) => {
    const { session, world, choices, cases } = setupMenuChoices();
    world.heightRanges.set(overworld, { minY: 0, maxY });
    select(session, cellOf({ ...from, y: maxY }), cellOf({ ...to, y: maxY }));
    enterTerrainConfirm(session, "removeAbove");
    expect(choices.openTerrainConfirm(playerId)).toBeUndefined();
    expect(cases.confirmTerrain.execute).toHaveBeenCalledExactlyOnceWith(
      command,
    );
  },
);

it("ends the shape menu when Fill below exceeds the mark cap", () => {
  const { session, choices, cases } = setupMenuChoices();
  select(session, from, cellOf({ ...from, x: 2000, z: 2000, y: 127 }));
  choices.openShapeMenu(playerId, tick);
  const shown = session.flow;
  expect(choices.chooseShape(playerId, "fillBelow", tick)).toBe("done");
  expect(session.flow).toBe(shown);
  expect(choices.openTerrainConfirm(playerId)).toBeUndefined();
  expect(cases.confirmTerrain.execute).not.toHaveBeenCalled();
});

it("ignores responses for players without a session", () => {
  const { choices, repo, refresh } = setupMenuChoices();
  const absent = asPlayerId("absent");
  expect(choices.openShapeMenu(absent, tick)).toEqual([]);
  expect(choices.openUtility(absent)).toEqual([]);
  expect(choices.chooseShape(absent, "cut", tick)).toBe("done");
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
          if (!("execute" in useCase)) continue;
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
      expect(choices.chooseShape(playerId, "buildShape", tick)).toBe("build");
      expect(session.flow).toEqual({ ...initial, menuLevel: "build" });
      expect(choices.chooseShape(playerId, "back", tick)).toBe("root");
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
      expect(choices.chooseShape(playerId, "adjustHeight", tick)).toBe("done");
      expect(choices.chooseShape(playerId, "adjustHeight", tick)).toBe("done");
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

it("returns the structure picker and reports empty packs only to the requesting player", () => {
  const { choices, cases, feedback } = setupMenuChoices();
  const list: Pick<ListStructures, "firstStep" | "rowsOf"> =
    cases.listStructures;
  const rows = [
    { name: structureHandle("house:cabin"), size: { x: 3, y: 4, z: 5 } },
  ];
  const step = {
    packs: ["house", "empty"],
    direct: [],
    typed: [],
    dropped: true,
  };
  vi.spyOn(list, "firstStep").mockReturnValue(step);
  vi.spyOn(list, "rowsOf").mockImplementation((pack) =>
    pack === "house" ? rows : [],
  );
  const show = vi.spyOn(feedback, "showMessage");
  expect(choices.openStructurePicker()).toEqual(step);
  expect(choices.openStructurePack("house", playerId)).toEqual(rows);
  expect(show).not.toHaveBeenCalled();
  const other = asPlayerId("other");
  expect(choices.openStructurePack("empty", other)).toEqual([]);
  expect(show).toHaveBeenCalledExactlyOnceWith(other, {
    message: "structureNotFound",
  });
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
  ["raise", "placer", 1],
  ["lower", "placer", -1],
  ["chooseStructure", "structurePicker", 0],
  ["endPaste", "done", 0],
  ["cancel", "done", 0],
  [undefined, "done", 0],
  ["newCopy", "done", 0],
] as const)(
  "dispatches placer entry %s only while aiming a borrowed structure",
  (entry, result, delta) => {
    const { session, choices, cases, refresh } = setupMenuChoices();
    expect(choices.choosePlacer(playerId, entry)).toBe("done");
    const box = cellBox(from, to);
    session.completeCopy(
      selectionOf(overworld, box, stone),
      structureClipboard(box),
    );
    expect(choices.choosePlacer(playerId, entry)).toBe("done");
    session.loadStructure(
      borrowedClipboard({
        name: structureHandle("pack:a"),
        size: { x: 1, y: 2, z: 3 },
        front: "south",
        lift: 4,
      }),
      undefined,
    );
    for (const id of ["newCopy", "endPaste", "cancel"])
      expect(choices.choosePaste(playerId, id)).toBe(false);
    const tryChoosePlacer = vi.spyOn(choices, "tryChoosePlacer");
    expect(choices.choosePlacer(playerId, entry)).toBe(result);
    expect(tryChoosePlacer).toHaveReturnedWith(
      entry === "newCopy" ? undefined : result,
    );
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

function aimForMenu(borrowed: boolean) {
  const context = setupMenuChoices();
  const { session, structures } = context;
  const box = cellBox(from, from);
  const copied = structureClipboard(box, () => stone, structures);
  if (borrowed) {
    session.loadStructure(
      borrowedClipboard({
        name: copied.contents.handle,
        size: copied.size,
        front: "south",
        lift: 4,
      }),
      undefined,
    );
  } else {
    session.completeCopy(selectionOf(overworld, box, stone), copied);
  }
  return context;
}

it.each([false, true])(
  "checks the current target before confirming a menu choice with borrowed=%s",
  (borrowed) => {
    const {
      session,
      choices,
      cases,
      refresh,
      refreshAfterPaste,
      world,
      structures,
    } = aimForMenu(borrowed);
    const place = vi.spyOn(structures, "place");
    const target = cellOf({
      ...from,
      x: from.x + (borrowed ? 2 : 0),
      y: from.y + (borrowed ? 4 : 1),
    });
    const open = () =>
      borrowed ? choices.openPlacer(playerId) : choices.openPaste(playerId);
    const choose = () =>
      borrowed
        ? choices.tryChoosePlacer(playerId, "placeHere")
        : choices.choosePaste(playerId, "pasteHere");
    const tap = () =>
      borrowed
        ? session.standPaste({
            dimensionId: overworld,
            cell: from,
            facing: "east",
          })
        : session.tapPaste(blockTapOf(overworld, from), 0, "east");
    tap();
    expect(open()[0]?.id).toBe(borrowed ? "placeHere" : "pasteHere");
    session.pasted();
    expect(choose()).toBe(borrowed ? undefined : false);
    expect(cases.confirmPaste.confirm).not.toHaveBeenCalled();
    expect(place).not.toHaveBeenCalled();
    expect(refreshAfterPaste).not.toHaveBeenCalled();

    tap();
    const clipboard = session.clipboard;
    const flow = session.flow;
    world.protectedCells.add(cellKey(target));
    expect(choose()).toBe(borrowed ? "done" : true);
    expect(cases.confirmPaste.confirm).toHaveReturnedWith("refused");
    expect(place).not.toHaveBeenCalled();
    expect(session.clipboard).toBe(clipboard);
    expect(session.flow).toEqual(flow);
    expect(refreshAfterPaste).not.toHaveBeenCalled();
    world.protectedCells.clear();
    cases.confirmPaste.confirm.mockClear();
    expect(choose()).toBe(borrowed ? "done" : true);
    expect(place).toHaveBeenCalledTimes(1);
    expect(world.stateAt(overworld, target)).toEqual(stone);
    expect(cases.confirmPaste.confirm).toHaveBeenCalledExactlyOnceWith({
      playerId,
      tick,
    });
    expect(refreshAfterPaste).toHaveBeenCalledExactlyOnceWith(playerId);
    expect(refresh).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "turns and remembers the front through a full cycle with target %s",
  (hasTarget) => {
    const { choices, session, memory, refresh } = aimForMenu(true);
    if (hasTarget)
      session.standPaste({
        dimensionId: overworld,
        cell: from,
        facing: "north",
      });
    const handle = session.clipboard?.contents.handle;
    for (const front of ["east", "north", "west", "south"]) {
      expect(choices.choosePlacer(playerId, "rotate")).toBe("placer");
      expect(session.clipboard && frontOf(session.clipboard)).toBe(front);
      expect(memory.remember).toHaveBeenLastCalledWith(handle, {
        front,
        lift: 4,
      });
      expect(refresh).toHaveBeenLastCalledWith(playerId);
    }
    expect(memory.remember).toHaveBeenCalledTimes(4);
    expect(refresh).toHaveBeenCalledTimes(4);
  },
);

it("keeps the picker and exit available without reopening the menu on reading refusals", () => {
  const { session, choices, feedback, refresh, memory } = setupMenuChoices();
  const clipboard = borrowedClipboard({
    name: structureHandle("pack:room"),
    size: { x: 3, y: 2, z: 3 },
    front: undefined,
    lift: 2,
  });
  session.loadStructure(clipboard, {
    cell: from,
    dimensionId: overworld,
    facing: "north",
  });
  const flow = session.flow;
  expect(choices.tryChoosePlacer(playerId, "placeHere")).toBeUndefined();
  for (const entry of ["rotate", "raise", "lower"])
    expect(choices.tryChoosePlacer(playerId, entry)).toBe("done");
  expect(feedback.messages).toEqual(
    Array(3).fill({ message: "structureReading" }),
  );
  expect(refresh).not.toHaveBeenCalled();
  expect(memory.remember).not.toHaveBeenCalled();
  expect(session.flow).toBe(flow);
  expect(session.clipboard).toBe(clipboard);
  expect(choices.tryChoosePlacer(playerId, "chooseStructure")).toBe(
    "structurePicker",
  );
  expect(choices.tryChoosePlacer(playerId, "endPaste")).toBe("done");
  expect(session.clipboard).toBeUndefined();
});
