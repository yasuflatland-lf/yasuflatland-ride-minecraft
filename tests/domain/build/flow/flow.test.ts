import * as fc from "fast-check";
import { expect, it } from "vitest";
import { blockStateOf } from "../../../../src/domain/build/blockState";
import {
  boxWithHeight,
  cellBox,
  sizeOf,
} from "../../../../src/domain/build/box";
import { isUsableMaterial } from "../../../../src/domain/build/edit/guard";
import {
  adjustHeight,
  chooseHeighted,
  confirmLiveHeight,
  confirmTappedSpan,
  enteredBaseHeight,
  setHeight,
  takesPointTap,
  tapAir,
  tapBlock,
  tappedSpanHeight,
} from "../../../../src/domain/build/flow/heightFlow";
import {
  buildEntries,
  buildMenu,
  closeBuildMenu,
  contentsMenu,
  isShapeEntryOffered,
  openBuildMenu,
  shapeMenu,
  stairContentsMenu,
  terraceMenu,
  terrainMenu,
  utilityMenu,
} from "../../../../src/domain/build/flow/menu";
import { beginPasteAim } from "../../../../src/domain/build/flow/paste";
import {
  airPressOffersUndo,
  opensUtilityMenu,
} from "../../../../src/domain/build/flow/press";
import {
  chooseStairs,
  fixStairGoal,
} from "../../../../src/domain/build/flow/stairFlow";
import {
  type BuildFlow,
  dimensionOf,
  startOf,
} from "../../../../src/domain/build/flow/state";
import {
  backToAiming,
  cancel,
} from "../../../../src/domain/build/flow/stepBack";
import { cornerTaps, tapsForBox } from "../../../../src/domain/build/flow/taps";
import { chooseTerrain } from "../../../../src/domain/build/flow/terrainFlow";
import {
  selectionHeightLimit,
  selectionOf,
} from "../../../../src/domain/build/selection";
import {
  BuildSession,
  busyMessageOf,
} from "../../../../src/domain/build/session";
import { shapeOf } from "../../../../src/domain/build/shape/shape";
import { BUILD_SPEC } from "../../../../src/domain/build/spec";
import { staircaseToward } from "../../../../src/domain/build/stairs/staircase";
import {
  fillStylesFor,
  type HeightedKind,
} from "../../../../src/domain/build/volume/kind";
import { cellOf } from "../../../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../../src/domain/shared/ids";
import { PLACE_KEPT_BLOCKS } from "../../../../src/domain/shared/keptBlocks";
import { selectionBoxOf } from "../../../../src/test-pack/scenarios/support/buildSelection";
import { OVERWORLD_RANGE } from "../../../helpers/buildHeightRange";
import { cell, cellIn, nearCell } from "../../../support/arbitraries";
import {
  holdClipboard,
  structureClipboard,
} from "../../../support/buildClipboard";
import {
  chooseHeightedFlow,
  confirmEndpointHeight,
  heightAimingOver,
  selectedBetween,
  selectionFlows,
  tappedSelection,
} from "../../../support/buildSelection";
import {
  enterStairContents,
  selectBetween,
  startAt,
} from "../../../support/buildSession";
import { dirt, stone } from "../../../support/buildValues";

// Aligned corners exercise the line and horizontal rectangle branches.
const boxCorner = cellIn(15);
// Leave headroom for the full selection height so the world cap does not flatten the shape.
const base = cell.map((c) =>
  cellOf({ ...c, y: Math.min(c.y, OVERWORLD_RANGE.maxY - 20) }),
);
const dim = asDimensionId("minecraft:overworld");
const other = asDimensionId("minecraft:nether");
const materials = fc
  .tuple(
    fc.string(),
    fc.dictionary(
      fc.string(),
      fc.oneof(fc.string(), fc.integer(), fc.boolean()),
    ),
  )
  .map(([typeId, states]) => blockStateOf(typeId, states));
const idle: BuildFlow = { kind: "idle" };
// Nearby taps exercise line, level and box selections.
const flows = fc
  .tuple(nearCell, nearCell)
  .chain(([a, b]) =>
    fc.constantFrom(
      idle,
      tapBlock(idle, dim, a, stone, OVERWORLD_RANGE),
      selectedBetween({ from: a, to: b, dimensionId: dim, material: stone }),
    ),
  );

it("keeps the same flow object exactly when it ignores a point tap", async () => {
  const { inProgress } = selectionFlows(
    cellOf({ x: 0, y: 64, z: 0 }),
    dim,
    stone,
  );
  const flow = fc.oneof(flows, fc.constantFrom(...inProgress, beginPasteAim()));
  await fc.assert(
    fc.property(flow, cell, fc.constantFrom(dim, other), (before, at, id) => {
      const after = tapBlock(before, id, at, dirt, OVERWORLD_RANGE);
      expect(after === before).toBe(!takesPointTap(before));
    }),
  );
});

it("selects the capped span immediately when the taps differ in height", async () => {
  const overworldCell = cell;
  await fc.assert(
    fc.property(
      overworldCell,
      overworldCell,
      materials,
      (from, to, material) => {
        fc.pre(from.y !== to.y);
        const point = tapBlock(idle, dim, from, material, OVERWORLD_RANGE);
        const flow = tapAir(point, to, OVERWORLD_RANGE);

        expect(flow).toMatchObject({
          kind: "selected",
          freshEnd: true,
          taps: { from, to },
          selection: { material },
        });
        if (flow.kind !== "selected") throw new Error("Expected selected span");
        const { box } = flow.selection;
        expect(box.min).toEqual({
          x: Math.min(from.x, to.x),
          y: Math.min(from.y, to.y),
          z: Math.min(from.z, to.z),
        });
        expect(box.max.x).toBe(Math.max(from.x, to.x));
        expect(box.max.z).toBe(Math.max(from.z, to.z));
        expect(sizeOf(box).y).toBe(
          Math.min(
            Math.abs(from.y - to.y) + 1,
            selectionHeightLimit(cellBox(from, to), OVERWORLD_RANGE),
          ),
        );
      },
    ),
  );
});

it("detects only transitions into base height", async () => {
  const endpoint = fc
    .tuple(cell, cell)
    .map(([from, to]) =>
      tapAir(
        tapBlock(idle, dim, from, stone, OVERWORLD_RANGE),
        { ...to, y: from.y },
        OVERWORLD_RANGE,
      ),
    );
  const flow = fc.oneof(flows, endpoint);
  await fc.assert(
    fc.property(flow, flow, (before, after) => {
      expect(enteredBaseHeight(before, after)).toBe(
        after.kind === "baseHeight" && before.kind !== "baseHeight",
      );
    }),
  );
});

it("uses the minimum and maximum box corners as taps", async () => {
  await fc.assert(
    fc.property(cell, cell, (a, b) => {
      const box = cellBox(a, b);
      expect(cornerTaps(box)).toEqual({ from: box.min, to: box.max });
    }),
  );
});

it("shares the start across selection flows and keeps both taps", async () => {
  await fc.assert(
    fc.property(
      cell,
      fc.integer({ min: 1, max: 20 }),
      fc.integer({ min: 1, max: 20 }),
      (from, dx, dz) => {
        const to = cellOf({ x: from.x - dx, y: from.y, z: from.z + dz });
        const point = tapBlock(idle, dim, from, stone, OVERWORLD_RANGE);
        const base = tapAir(point, to, OVERWORLD_RANGE);
        const selected = confirmEndpointHeight(base);
        for (const flow of [
          base,
          selected,
          chooseHeightedFlow(selected, "cube"),
          chooseTerrain(selected, "fillBelow"),
        ]) {
          expect(flow).toMatchObject({ taps: { from, to } });
          expect(startOf(flow)).toBe(startOf(point));
          expect(dimensionOf(flow)).toBe(dim);
        }
        for (const flow of [idle, beginPasteAim()]) {
          expect(startOf(flow)).toBeUndefined();
          expect(dimensionOf(flow)).toBeUndefined();
        }
      },
    ),
  );
});

it("cancel always reaches idle, and air without an endpoint changes nothing", async () => {
  await fc.assert(
    fc.property(flows, (flow) => {
      expect(cancel()).toEqual(idle);
      expect(tapAir(flow, undefined, OVERWORLD_RANGE)).toBe(flow);
      expect(backToAiming(flow)).toBe(flow);
    }),
  );
});

it("selects the same box from an air press or a second block tap", async () => {
  await fc.assert(
    // Nearby taps are more likely to share a height or match on two axes to form a line.
    fc.property(nearCell, nearCell, (a, b) => {
      const endpoint = tapAir(
        tapBlock(idle, dim, a, stone, OVERWORLD_RANGE),
        b,
        OVERWORLD_RANGE,
      );
      const aiming = tapBlock(idle, dim, a, stone, OVERWORLD_RANGE);
      expect(aiming).toEqual({
        kind: "point1",
        start: { dimensionId: dim, cell: a, material: stone },
      });
      expect(tapBlock(aiming, dim, b, dirt, OVERWORLD_RANGE)).toEqual(endpoint);
      expect(tapAir(aiming, b, OVERWORLD_RANGE)).toEqual(endpoint);
      const box = cellBox(a, b);
      const isLine = shapeOf(a, b).kind === "line";
      expect(endpoint).toMatchObject({
        kind: isLine || a.y !== b.y ? "selected" : "baseHeight",
        freshEnd: true,
      });
      expect(selectionBoxOf(confirmEndpointHeight(endpoint))).toEqual(
        isLine
          ? box
          : boxWithHeight(box, tappedSpanHeight(box, OVERWORLD_RANGE)),
      );
    }),
  );
});

it("starts live height at one layer for level taps that do not form a line", async () => {
  await fc.assert(
    fc.property(cell, cell, (from, end) => {
      const to = { ...end, y: from.y };
      fc.pre(from.x !== to.x && from.z !== to.z);
      const point = tapBlock(idle, dim, from, stone, OVERWORLD_RANGE);
      expect(tapAir(point, to, OVERWORLD_RANGE)).toMatchObject({
        kind: "baseHeight",
        baseBox: cellBox(from, to),
        liveHeight: 1,
        freshEnd: true,
      });
    }),
  );
});

it("selects a single cell immediately and offers Stairs and Terrace", async () => {
  await fc.assert(
    fc.property(cell, materials, (foot, material) => {
      const point = tapBlock(idle, dim, foot, material, OVERWORLD_RANGE);
      for (const flow of [
        tapAir(point, foot, OVERWORLD_RANGE),
        tapBlock(point, dim, foot, material, OVERWORLD_RANGE),
      ]) {
        expect(flow).toMatchObject({
          kind: "selected",
          freshEnd: true,
          taps: { from: foot, to: foot },
          selection: { box: cellBox(foot, foot), material },
        });
        expect(shapeMenu(flow, undefined).map(({ id }) => id)).toEqual([
          "fill",
          "cut",
          "buildShape",
          "stairs",
          "terrace",
          "removeAbove",
          "fillBelow",
          "copy",
          "cancel",
        ]);
        expect(chooseStairs(flow, "stairs").kind).toBe("stairAim");
        expect(chooseStairs(flow, "terrace").kind).toBe("stairAim");
      }
    }),
  );
});

it("selects lines immediately along every axis", async () => {
  await fc.assert(
    fc.property(cell, cell, (from, end) => {
      for (const axis of ["x", "y", "z"] as const) {
        if (from[axis] === end[axis]) continue;
        const to = { ...from, [axis]: end[axis] };
        const point = tapBlock(idle, dim, from, stone, OVERWORLD_RANGE);
        expect(tapAir(point, to, OVERWORLD_RANGE)).toMatchObject({
          kind: "selected",
          freshEnd: true,
          selection: { box: cellBox(from, to) },
        });
      }
    }),
  );
});

it("a block tap in another dimension starts a fresh point 1 before selection", async () => {
  await fc.assert(
    fc.property(flows, cell, (flow, at) => {
      if (flow.kind === "selected") return;
      const before = structuredClone(flow);
      expect(tapBlock(flow, other, at, dirt, OVERWORLD_RANGE)).toEqual({
        kind: "point1",
        start: { dimensionId: other, cell: at, material: dirt },
      });
      expect(flow).toEqual(before);
    }),
  );
});

it("keeps the selection on subsequent air and block taps", async () => {
  await fc.assert(
    fc.property(cell, cell, cell, (a, b, c) => {
      const endpoint = selectedBetween({
        from: a,
        to: b,
        dimensionId: dim,
        material: stone,
      });
      expect(tapBlock(endpoint, dim, c, dirt, OVERWORLD_RANGE)).toBe(endpoint);
      expect(tapBlock(endpoint, other, c, dirt, OVERWORLD_RANGE)).toBe(
        endpoint,
      );
      expect(tapAir(endpoint, c, OVERWORLD_RANGE)).toBe(endpoint);
      expect(tapAir(idle, c, OVERWORLD_RANGE)).toBe(idle);
    }),
  );
});

it("offers the ordered root and build menus for every shape and returns unchanged from Back", async () => {
  await fc.assert(
    fc.property(base, fc.integer({ min: 1, max: 20 }), (from, size) => {
      for (const delta of [
        { x: size, y: 0, z: 0 },
        { x: 0, y: size, z: size },
        { x: size, y: 0, z: size },
        { x: size, y: size, z: 0 },
        { x: size, y: size, z: size },
      ]) {
        const to = cellOf({
          x: from.x + delta.x,
          y: from.y + delta.y,
          z: from.z + delta.z,
        });
        const flow = selectedBetween({
          from,
          to,
          dimensionId: dim,
          material: stone,
        });
        const shape = shapeOf(from, to);
        const before = structuredClone(flow);
        const rootIds = [
          "fill",
          "cut",
          ...(shape.kind === "line" ? [] : ["buildShape"]),
          ...(shape.kind === "line" && from.y === to.y
            ? ["stairs", "terrace"]
            : []),
          "removeAbove",
          "fillBelow",
          "copy",
          "cancel",
        ];
        expect(shapeMenu(flow, undefined).map((e) => e.id)).toEqual(rootIds);
        expect(buildMenu(flow)).toEqual([]);
        const opened = openBuildMenu(flow);
        expect(opened).toEqual({ ...flow, menuLevel: "build" });
        expect(shapeMenu(opened, undefined)).toEqual([]);
        expect(buildMenu(opened)).toEqual([
          ...buildEntries(shape),
          { id: "back" },
        ]);
        expect(closeBuildMenu(opened)).toEqual(flow);
        expect(adjustHeight(opened, OVERWORLD_RANGE)).toBe(opened);
        expect(adjustHeight(idle, OVERWORLD_RANGE)).toBe(idle);
        if (shape.kind === "line")
          expect(adjustHeight(flow, OVERWORLD_RANGE)).toBe(flow);
        expect(closeBuildMenu(flow)).toBe(flow);
        expect(openBuildMenu(opened)).toBe(opened);
        expect(tapAir(opened, to, OVERWORLD_RANGE)).toBe(opened);
        expect(Object.isFrozen(opened)).toBe(true);
        for (const entry of [
          ...shapeMenu(flow, undefined),
          ...buildMenu(opened),
        ]) {
          expect(isShapeEntryOffered(flow, entry.id, undefined)).toBe(
            rootIds.includes(entry.id),
          );
          expect(isShapeEntryOffered(opened, entry.id, undefined)).toBe(
            buildMenu(opened).some((e) => e.id === entry.id),
          );
        }
        expect(flow).toEqual(before);
      }
      for (const flow of [
        idle,
        tapBlock(idle, dim, from, stone, OVERWORLD_RANGE),
        beginPasteAim(),
        chooseHeightedFlow(
          confirmEndpointHeight(
            tapAir(
              tapBlock(idle, dim, from, stone, OVERWORLD_RANGE),
              cellOf({
                ...from,
                x: from.x + 2,
                z: from.z + 2,
              }),
              OVERWORLD_RANGE,
            ),
          ),
          "gable",
        ),
        chooseTerrain(
          confirmEndpointHeight(
            tapAir(
              tapBlock(idle, dim, from, stone, OVERWORLD_RANGE),
              from,
              OVERWORLD_RANGE,
            ),
          ),
          "removeAbove",
        ),
      ]) {
        expect(openBuildMenu(flow)).toBe(flow);
        expect(closeBuildMenu(flow)).toBe(flow);
        expect(shapeMenu(flow, undefined)).toEqual([]);
        expect(buildMenu(flow)).toEqual([]);
        expect(isShapeEntryOffered(flow, "cancel", undefined)).toBe(false);
      }
    }),
  );
});

it("prepends Stop only for terrain in every utility flow and the selected root", async () => {
  await fc.assert(
    fc.property(
      base,
      nearCell,
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      (from, to, shown, confirmed, history) => {
        const { inProgress } = selectionFlows(from, dim, stone);
        const selected = selectedBetween({
          from,
          to,
          dimensionId: dim,
          material: stone,
        });
        const root = shown
          ? { ...selected, rootShown: true as const }
          : selected;
        const confirmedBox = confirmed ? root.selection : undefined;
        const rootIds = shapeMenu(root, undefined).map(({ id }) => id);
        for (const runningEdit of [undefined, "edit", "terrain"] as const) {
          const stop = runningEdit === "terrain" ? ["stopTerrain"] : [];
          expect(busyMessageOf(runningEdit)).toBe(
            runningEdit === "terrain" ? "busyTerrain" : "busy",
          );
          expect(shapeMenu(root, runningEdit).map(({ id }) => id)).toEqual([
            ...stop,
            ...rootIds,
          ]);
          expect(isShapeEntryOffered(root, "stopTerrain", runningEdit)).toBe(
            runningEdit === "terrain",
          );
          for (const flow of [
            idle,
            ...inProgress,
            root,
            openBuildMenu(root),
            beginPasteAim(),
          ]) {
            expect(
              utilityMenu({
                flow,
                runningEdit,
                confirmedBox,
                hasHistory: history,
              }).map(({ id }) => id),
            ).toEqual([
              ...stop,
              ...(confirmed ? ["copy"] : []),
              ...(history ? ["undo"] : []),
              ...(flow.kind !== "idle" || confirmed ? ["clear"] : []),
            ]);
            if (flow !== root)
              expect(
                isShapeEntryOffered(flow, "stopTerrain", runningEdit),
              ).toBe(false);
          }
        }
      },
    ),
  );
});

it("offers utility entries exactly when their prerequisites exist", async () => {
  await fc.assert(
    fc.property(
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      cell,
      (confirmed, clipboard, history, aiming, at) => {
        const session = new BuildSession(asPlayerId("p"));
        const box = cellBox(at, at);
        if (confirmed) session.confirmBox(selectionOf(dim, box, stone));
        if (clipboard)
          holdClipboard(
            session,
            structureClipboard(box, () => stone),
          );
        if (history)
          session.finishEdit(
            {
              dimensionId: dim,
              changes: [{ cell: at, before: dirt, after: stone }],
            },
            "undoable",
          );
        if (aiming)
          startAt(session, { dimensionId: dim, cell: at, material: stone });
        expect(utilityMenu(session).map((e) => e.id)).toEqual([
          ...(confirmed && !aiming ? ["copy"] : []),
          ...(history ? ["undo"] : []),
          ...(confirmed || aiming ? ["clear"] : []),
        ]);
      },
    ),
  );
});

it("refuses unreadable, open and data-holding material regardless of block states", async () => {
  const refused = [
    ...PLACE_KEPT_BLOCKS,
    "minecraft:air",
    "minecraft:water",
    "minecraft:flowing_water",
    "minecraft:lava",
    "minecraft:flowing_lava",
    "minecraft:standing_sign",
    "minecraft:shulker_box",
  ];
  await fc.assert(
    fc.property(
      fc.constantFrom(...refused),
      fc.dictionary(fc.string(), fc.integer()),
      (id, states) => {
        expect(isUsableMaterial(blockStateOf(id, states))).toBe(false);
      },
    ),
  );
  expect(isUsableMaterial(undefined)).toBe(false);
  expect(
    isUsableMaterial(
      blockStateOf("minecraft:oak_stairs", { upside_down_bit: true }),
    ),
  ).toBe(true);
});

it("accepts every heighted kind only on its supported shapes", async () => {
  await fc.assert(
    fc.property(
      base,
      fc.integer({ min: 1, max: 20 }),
      fc.integer({ min: 1, max: 20 }),
      fc.integer({ min: 1, max: 20 }),
      fc.boolean(),
      (origin, dx, dy, dz, reverse) => {
        for (const [offset, ids] of [
          [
            { x: dx, y: 0, z: dz },
            [
              "fill",
              "frame",
              "gable",
              "hip",
              "cylinder",
              "sideCylinder",
              "sphere",
              "cube",
            ],
          ],
          [
            { x: dx, y: dy, z: dz },
            [
              "fill",
              "faces",
              "walls",
              "gable",
              "hip",
              "cylinder",
              "sideCylinder",
              "sphere",
              "cube",
            ],
          ],
          [{ x: dx, y: dy, z: 0 }, ["fill", "frame"]],
          [{ x: 0, y: dy, z: dz }, ["fill", "frame"]],
          [{ x: dx, y: 0, z: 0 }, ["fill"]],
          [{ x: 0, y: dy, z: 0 }, ["fill"]],
          [{ x: 0, y: 0, z: dz }, ["fill"]],
        ] as const) {
          const end = cellOf({
            x: origin.x + offset.x,
            y: origin.y + offset.y,
            z: origin.z + offset.z,
          });
          const from = reverse ? end : origin;
          const to = reverse ? origin : end;
          const flow = selectedBetween({
            from,
            to,
            dimensionId: dim,
            material: stone,
          });
          expect(buildEntries(shapeOf(from, to)).map((e) => e.id)).toEqual(ids);
          for (const kind of [
            "gable",
            "hip",
            "cylinder",
            "sphere",
            "cube",
          ] as const) {
            const result = chooseHeighted(flow, kind, OVERWORLD_RANGE);
            if (!(ids as readonly string[]).includes(kind)) {
              expect(result).toEqual({ refused: "shape" });
              continue;
            }
            if ("refused" in result) throw new Error(result.refused);
            const chosen = result.flow;
            const locked = kind !== "gable" && kind !== "hip";
            expect(chosen).toEqual({
              kind: "heightStep",
              heightedKind: kind,
              base: { min: origin, max: { ...end, y: origin.y } },
              liveHeight: locked ? offset.y + 1 : 1,
              ...(!locked && offset.y !== 0
                ? { selectionBefore: cellBox(origin, end) }
                : {}),
              heightLocked: locked,
              start: { dimensionId: dim, cell: from, material: stone },
              taps: { from, to },
            });
            expect(contentsMenu(chosen).map((e) => e.id)).toEqual(
              kind === "cylinder" || kind === "cube"
                ? ["fill", "hollow", "tube", "cancel"]
                : ["fill", "hollow", "cancel"],
            );
            if (locked) expect(setHeight(chosen, 999)).toBe(chosen);
            expect(backToAiming(chosen)).toEqual({
              kind: "point1",
              start: { dimensionId: dim, cell: from, material: stone },
            });
          }
        }
      },
    ),
  );
});

it.each(["gable", "hip"] as const)(
  "locks a stair %s to its pitch and keeps the original box for Undo",
  (kind) => {
    const min = cellOf({ x: 0, y: OVERWORLD_RANGE.maxY - 2, z: 0 });
    const box = cellBox(min, cellOf({ x: 4, y: min.y + 1, z: 6 }));
    const stair = blockStateOf("minecraft:oak_stairs", {
      weirdo_direction: 3,
      upside_down_bit: true,
    });
    const selected = {
      kind: "selected",
      menuLevel: "build",
      ...tappedSelection(selectionOf(dim, box, stair), box.min, box.max),
    } as const;
    const flow = chooseHeightedFlow(selected, kind);
    expect(flow).toMatchObject({
      kind: "heightStep",
      base: boxWithHeight(box, 1),
      selectionBefore: box,
      heightLocked: true,
      roofStyle: "stair",
      liveHeight: 3,
    });
    expect(setHeight(flow, 1)).toBe(flow);
    const cube = chooseHeightedFlow(selected, "cube");
    expect(cube).toMatchObject({ liveHeight: 2 });
    expect(cube).not.toHaveProperty("roofStyle");

    const aboveTop = {
      ...selected,
      selection: selectionOf(
        dim,
        cellBox({ ...box.min, y: min.y + 1 }, { ...box.max, y: min.y + 1 }),
        stair,
      ),
    };
    expect(chooseHeighted(aboveTop, kind, OVERWORLD_RANGE)).toEqual({
      refused: "aboveWorld",
    });
  },
);

it("roof and paste stages accept only their own transitions and ignore selection taps", async () => {
  await fc.assert(
    fc.property(
      boxCorner,
      boxCorner,
      fc.constantFrom("gable" as const, "hip" as const),
      fc.integer(),
      (a, b, kind, height) => {
        const endpoint = selectedBetween({
          from: a,
          to: b,
          dimensionId: dim,
          material: stone,
        });
        const shape = shapeOf(a, b);
        const roof = chooseHeighted(endpoint, kind, OVERWORLD_RANGE);
        if (
          shape.kind === "box" ||
          (shape.kind === "rect" && shape.flat === "y")
        ) {
          expect(roof).toEqual({
            flow: {
              kind: "heightStep",
              heightLocked: false,
              base: boxWithHeight(cellBox(a, b), 1),
              ...(shape.kind === "box"
                ? { selectionBefore: endpoint.selection.box }
                : {}),
              heightedKind: kind,
              liveHeight: 1,
              start: { dimensionId: dim, cell: a, material: stone },
              taps: { from: a, to: b },
            },
          });
        } else expect(roof).toEqual({ refused: "shape" });
        const horizontal = chooseHeightedFlow(
          confirmEndpointHeight(
            tapAir(
              tapBlock(idle, dim, a, stone, OVERWORLD_RANGE),
              cellOf({
                x: a.x + 2,
                y: a.y,
                z: a.z + 3,
              }),
              OVERWORLD_RANGE,
            ),
          ),
          kind,
        );
        const paste = beginPasteAim();
        for (const flow of [
          idle,
          tapBlock(idle, dim, a, stone, OVERWORLD_RANGE),
          endpoint,
          horizontal,
          paste,
        ]) {
          expect(setHeight(flow, height)).toEqual(
            flow.kind === "heightStep" ? { ...flow, liveHeight: height } : flow,
          );
          if (flow.kind !== "selected")
            expect(chooseHeighted(flow, kind, OVERWORLD_RANGE)).toEqual({
              refused: "shape",
            });
          expect(contentsMenu(flow)).toEqual(
            flow.kind === "heightStep"
              ? [{ id: "fill" }, { id: "hollow" }, { id: "cancel" }]
              : [],
          );
          expect(cancel()).toEqual(idle);
        }
        for (const flow of [horizontal, paste]) {
          expect(tapBlock(flow, other, b, dirt, OVERWORLD_RANGE)).toBe(flow);
          expect(tapAir(flow, b, OVERWORLD_RANGE)).toBe(flow);
          expect(backToAiming(flow)).toEqual(
            flow.kind === "heightStep"
              ? {
                  kind: "point1",
                  start: {
                    dimensionId: flow.start.dimensionId,
                    cell: flow.taps.from,
                    material: flow.start.material,
                  },
                }
              : flow,
          );
        }
      },
    ),
  );
});

it("roof Cancel preserves the original first point for either selection direction", async () => {
  await fc.assert(
    fc.property(
      base,
      fc.integer({ min: 1, max: 20 }),
      fc.integer({ min: 1, max: 20 }),
      fc.boolean(),
      (a, dx, dz, reverse) => {
        const b = { x: a.x + dx, y: a.y, z: a.z + dz };
        const from = reverse ? b : a;
        const to = reverse ? a : b;
        const endpoint = confirmEndpointHeight(
          tapAir(
            tapBlock(idle, dim, cellOf(from), stone, OVERWORLD_RANGE),
            cellOf(to),
            OVERWORLD_RANGE,
          ),
        );
        for (const kind of ["gable", "hip"] as const) {
          expect(backToAiming(chooseHeightedFlow(endpoint, kind))).toEqual({
            kind: "point1",
            start: { dimensionId: dim, cell: from, material: stone },
          });
        }
      },
    ),
  );
});

it("offers each heighted kind's fill styles followed by Cancel", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom<HeightedKind>(
        "gable",
        "hip",
        "cylinder",
        "sphere",
        "cube",
      ),
      cell,
      cell,
      (kind, from, to) => {
        const flow: BuildFlow = {
          kind: "heightStep",
          base: cellBox(from, to),
          heightedKind: kind,
          liveHeight: 1,
          heightLocked: false,
          start: { dimensionId: dim, cell: from, material: stone },
          taps: { from, to },
        };
        expect(contentsMenu(flow).map((entry) => entry.id)).toEqual([
          ...fillStylesFor(kind),
          "cancel",
        ]);
      },
    ),
  );
});

it("opens the utility menu when sneaking or idle, never otherwise", async () => {
  const flows: BuildFlow[] = [
    { kind: "idle" },
    {
      kind: "point1",
      start: {
        dimensionId: dim,
        cell: cellOf({ x: 0, y: 0, z: 0 }),
        material: stone,
      },
    },
  ];
  await fc.assert(
    fc.property(fc.constantFrom(...flows), fc.boolean(), (flow, sneaking) => {
      expect(opensUtilityMenu(flow, sneaking)).toBe(
        sneaking || flow.kind === "idle",
      );
    }),
  );
});

it("offers Undo on a plain air press only when idle", async () => {
  const cell = cellOf({ x: 0, y: 0, z: 0 });
  const flows: BuildFlow[] = [
    { kind: "idle" },
    { kind: "point1", start: { dimensionId: dim, cell, material: stone } },
    {
      kind: "selected",
      menuLevel: "root",
      ...tappedSelection(
        selectionOf(dim, cellBox(cell, cell), stone),
        cell,
        cell,
      ),
    },
    {
      kind: "heightStep",
      base: cellBox(cell, cell),
      heightedKind: "cylinder",
      liveHeight: 1,
      heightLocked: false,
      start: { dimensionId: dim, cell, material: stone },
      taps: { from: cell, to: cell },
    },
    beginPasteAim(),
    beginPasteAim(),
  ];
  await fc.assert(
    fc.property(fc.constantFrom(...flows), (flow) => {
      expect(airPressOffersUndo(flow)).toBe(flow.kind === "idle");
      if (flow.kind === "idle") expect(airPressOffersUndo(flow)).toBe(true);
      if (flow.kind === "selected")
        expect(opensUtilityMenu(flow, false)).toBe(true);
    }),
  );
});

it("enters the terrain confirmation only from an end point, keeps the points, and returns to aiming on Cancel", async () => {
  await fc.assert(
    fc.property(boxCorner, boxCorner, cell, (a, b, c) => {
      const first = tapBlock(idle, dim, a, stone, OVERWORLD_RANGE);
      const endpoint = selectedBetween({
        from: a,
        to: b,
        dimensionId: dim,
        material: stone,
      });
      for (const flow of [idle, first, beginPasteAim()])
        expect(chooseTerrain(flow, "removeAbove")).toBe(flow);
      const confirming = chooseTerrain(endpoint, "removeAbove");
      expect(confirming).toEqual({
        kind: "terrainConfirm",
        op: "removeAbove",
        ...tappedSelection(selectionOf(dim, cellBox(a, b), stone), a, b),
      });
      expect(chooseTerrain(confirming, "removeAbove")).toBe(confirming);
      expect(tapBlock(confirming, dim, c, stone, OVERWORLD_RANGE)).toBe(
        confirming,
      );
      expect(tapAir(confirming, c, OVERWORLD_RANGE)).toBe(confirming);
      expect(backToAiming(confirming)).toEqual(first);
      expect(cancel()).toEqual(idle);
      expect(opensUtilityMenu(confirming, false)).toBe(false);
      expect(airPressOffersUndo(confirming)).toBe(false);
    }),
  );
});

it("offers an ordered subsequence of root entries for every selected shape", async () => {
  const order: readonly string[] = [
    "adjustHeight",
    "fill",
    "cut",
    "buildShape",
    "stairs",
    "terrace",
    "removeAbove",
    "fillBelow",
    "copy",
    "cancel",
  ];
  await fc.assert(
    // Nearby cells are more likely to share one or two coordinates, yielding rectangles or lines.
    fc.property(nearCell, nearCell, fc.boolean(), (from, to, rootShown) => {
      const flow = selectedBetween({
        from,
        to,
        dimensionId: dim,
        material: stone,
      });
      const { min, max } = flow.selection.box;
      const isLine = shapeOf(min, max).kind === "line";
      const ids: string[] = shapeMenu(
        rootShown ? { ...flow, rootShown: true } : flow,
        undefined,
      ).map(({ id }) => id);
      expect(ids).toEqual(order.filter((id) => ids.includes(id)));
      expect(ids).toEqual(expect.arrayContaining(["fill", "cut"]));
      expect(ids.includes("buildShape")).toBe(!isLine);
      expect(ids.includes("adjustHeight")).toBe(!isLine && rootShown);
      expect(ids).not.toContain("place");
    }),
  );
});

it.each([
  [
    "box",
    { x: 2, y: 1, z: 2 },
    "fill,cut,buildShape,removeAbove,fillBelow,copy,cancel",
  ],
  [
    "single cell",
    { x: 0, y: 0, z: 0 },
    "fill,cut,buildShape,stairs,terrace,removeAbove,fillBelow,copy,cancel",
  ],
  [
    "horizontal row",
    { x: 3, y: 0, z: 0 },
    "fill,cut,stairs,terrace,removeAbove,fillBelow,copy,cancel",
  ],
  [
    "vertical line",
    { x: 0, y: 2, z: 0 },
    "fill,cut,removeAbove,fillBelow,copy,cancel",
  ],
] as const)(
  "lists the root entries in order for a %s",
  (_shape, to, expected) => {
    const from = cellOf({ x: 0, y: 0, z: 0 });
    const flow = selectedBetween({
      from,
      to: cellOf(to),
      dimensionId: dim,
      material: stone,
    });
    expect(
      shapeMenu(flow, undefined)
        .map(({ id }) => id)
        .join(),
    ).toBe(expected);
  },
);

it("offers terrain confirmation only in its confirmation state", async () => {
  await fc.assert(
    fc.property(cell, cell, (a, b) => {
      const endpoint = selectedBetween({
        from: a,
        to: b,
        dimensionId: dim,
        material: stone,
      });
      expect(terrainMenu(endpoint)).toEqual([]);
      const confirming = chooseTerrain(endpoint, "removeAbove");
      expect(shapeMenu(confirming, undefined)).toEqual([]);
      expect(terrainMenu(confirming).map((entry) => entry.id)).toEqual([
        "confirm",
        "cancel",
      ]);
    }),
  );
});

it("offers Stairs only for a horizontal row and returns from either stair flow to point 1", () => {
  const from = cellOf({ x: 2, y: 5, z: 0 });
  const point = tapBlock(idle, dim, from, stone, OVERWORLD_RANGE);
  const chosen = tapAir(point, cellOf({ ...from, x: 0 }), OVERWORLD_RANGE);
  const aim = chooseStairs(chosen, "stairs");
  if (aim.kind !== "stairAim") throw new Error("Expected stair aim");
  expect(aim.taps.from).toEqual(from);
  expect(aim.selectionBefore).toEqual(selectionBoxOf(chosen));
  const staircase = staircaseToward(aim.row, cellOf({ x: 50, y: 7, z: -4 }));
  if (!staircase) throw new Error("Expected staircase");
  const contents = fixStairGoal(aim, staircase);
  const session = new BuildSession(asPlayerId("p"));
  selectBetween(session, {
    dimensionId: dim,
    from,
    to: cellOf({ ...from, x: 0 }),
    material: stone,
  });
  enterStairContents(session, "stairs", cellOf({ x: 50, y: 7, z: -4 }));
  expect(session.isInBuildMode).toBe(true);
  expect(fixStairGoal(chosen, staircase)).toBe(chosen);
  expect(backToAiming(aim)).toEqual(point);
  expect(backToAiming(contents)).toEqual(point);
  expect(stairContentsMenu(aim)).toEqual([]);
  expect(stairContentsMenu(contents)).toEqual([
    { id: "passage" },
    { id: "fillBelow" },
    { id: "stepsOnly" },
    { id: "cancel" },
  ]);
  for (const to of [
    { ...from, y: 7 },
    { ...from, x: 0, z: 2 },
  ]) {
    const other = confirmEndpointHeight(tapAir(point, to, OVERWORLD_RANGE));
    expect(isShapeEntryOffered(other, "stairs", undefined)).toBe(false);
    expect(chooseStairs(other, "stairs")).toBe(other);
  }
  expect(shapeMenu(chosen, undefined).map(({ id }) => id)).toEqual([
    "fill",
    "cut",
    "stairs",
    "terrace",
    "removeAbove",
    "fillBelow",
    "copy",
    "cancel",
  ]);
});

it("offers Stairs and Terrace after Build shape for a single-cell box only when both taps match it", async () => {
  await fc.assert(
    fc.property(cell, (foot) => {
      const point = tapBlock(idle, dim, foot, stone, OVERWORLD_RANGE);
      const selected = confirmEndpointHeight(
        tapBlock(point, dim, foot, stone, OVERWORLD_RANGE),
      );
      if (selected.kind !== "selected")
        throw new Error("Expected a selected cell");
      expect(shapeMenu(selected, undefined).map(({ id }) => id)).toEqual([
        "fill",
        "cut",
        "buildShape",
        "stairs",
        "terrace",
        "removeAbove",
        "fillBelow",
        "copy",
        "cancel",
      ]);
      const next = { ...foot, x: foot.x + 1 };
      for (const flow of [
        { ...selected, taps: { ...selected.taps, from: next } },
        { ...selected, taps: { ...selected.taps, to: next } },
        { ...selected, taps: { from: next, to: next } },
        {
          ...selected,
          selection: selectionOf(
            dim,
            boxWithHeight(cellBox(foot, foot), 2),
            stone,
          ),
        },
      ]) {
        for (const op of ["stairs", "terrace"] as const) {
          expect(isShapeEntryOffered(flow, op, undefined)).toBe(false);
          expect(chooseStairs(flow, op)).toBe(flow);
        }
      }
    }),
  );
});

it("opens Terrace confirmation from a single-cell foot", () => {
  const foot = cellOf({ x: 2, y: 5, z: 1 });
  const point = tapBlock(idle, dim, foot, stone, OVERWORLD_RANGE);
  const selected = confirmEndpointHeight(
    tapBlock(point, dim, foot, stone, OVERWORLD_RANGE),
  );
  const aim = chooseStairs(selected, "terrace");
  if (aim.kind !== "stairAim") throw new Error("Expected stair aim");
  expect(aim.op).toBe("terrace");
  expect(aim.row).toEqual({ min: foot, max: foot, y: 5, along: undefined });
  const staircase = staircaseToward(aim.row, cellOf({ x: 6, y: 7, z: 2 }));
  if (!staircase) throw new Error("Expected staircase");
  const contents = fixStairGoal(aim, staircase);
  expect(terraceMenu(contents)).toEqual([{ id: "confirm" }, { id: "cancel" }]);
  expect(stairContentsMenu(contents)).toEqual([]);
});

it("uses the rotated row for stairs and resumes aiming from its minimum corner", () => {
  const from = cellOf({ x: 3, y: 5, z: 0 });
  const to = cellOf({ ...from, x: 1 });
  const session = new BuildSession(asPlayerId("p"));
  selectBetween(session, { dimensionId: dim, from, to, material: stone });
  const rotated = cellBox(
    cellOf({ x: 2, y: 5, z: -1 }),
    cellOf({ x: 2, y: 5, z: 1 }),
  );
  session.replaceSelection(
    selectionOf(dim, rotated, stone),
    tapsForBox(rotated, { from, to }),
    OVERWORLD_RANGE,
  );
  const aim = chooseStairs(session.flow, "stairs");
  expect(aim).toMatchObject({
    kind: "stairAim",
    row: { ...rotated, along: "z", y: 5 },
    selectionBefore: rotated,
  });
  expect(backToAiming(aim)).toEqual({
    kind: "point1",
    start: { dimensionId: dim, material: stone, cell: rotated.min },
  });
});

it("re-enters live height at the clamped tapped span", async () => {
  await fc.assert(
    fc.property(cell, cell, (from, to) => {
      const box = cellBox(from, to);
      const selected = selectedBetween({
        from,
        to,
        dimensionId: dim,
        material: stone,
      });
      fc.pre(
        shapeOf(selected.selection.box.min, selected.selection.box.max).kind !==
          "line",
      );
      const flow = heightAimingOver(selected);
      const expected = Math.min(
        Math.abs(to.y - from.y) + 1,
        Math.max(
          1,
          Math.min(
            OVERWORLD_RANGE.maxY - box.min.y + 1,
            Math.floor(
              BUILD_SPEC.maxCopyVolume /
                ((Math.abs(to.x - from.x) + 1) * (Math.abs(to.z - from.z) + 1)),
            ),
          ),
        ),
      );
      expect(tappedSpanHeight(box, OVERWORLD_RANGE)).toBe(expected);
      expect(flow.liveHeight).toBe(tappedSpanHeight(box, OVERWORLD_RANGE));
      const adjusted = heightAimingOver({
        ...selected,
        selection: selectionOf(dim, box, stone),
      });
      expect(adjusted).toEqual({
        ...flow,
        selection: selectionOf(dim, box, stone),
      });
    }),
  );
});

it("confirms the initial tapped span or the reopened box independently of the live aim", async () => {
  await fc.assert(
    fc.property(
      cell,
      cell,
      fc.constantFrom(dim, other),
      fc.constantFrom(stone, dirt),
      fc.integer(),
      (from, to, dimensionId, material, liveHeight) => {
        const selected = selectedBetween({ from, to, dimensionId, material });
        fc.pre(
          shapeOf(selected.selection.box.min, selected.selection.box.max)
            .kind !== "line",
        );
        const flow = heightAimingOver(selected);
        const box = cellBox(from, to);
        const expected = {
          kind: "selected",
          menuLevel: "root",
          ...tappedSelection(
            selectionOf(
              dimensionId,
              boxWithHeight(box, tappedSpanHeight(box, OVERWORLD_RANGE)),
              material,
            ),
            from,
            to,
          ),
        };
        expect(
          confirmTappedSpan({ ...flow, liveHeight }, OVERWORLD_RANGE),
        ).toEqual(expected);
        const confirmed = confirmLiveHeight({
          ...flow,
          liveHeight: Math.min(2, selectionHeightLimit(box, OVERWORLD_RANGE)),
        });
        const reopened = adjustHeight(confirmed, OVERWORLD_RANGE);
        if (reopened.kind === "baseHeight")
          expect(
            confirmTappedSpan({ ...reopened, liveHeight }, OVERWORLD_RANGE),
          ).toEqual(confirmed);
      },
    ),
  );
});

it("keeps the fresh endpoint through live height updates but ends it on confirmation and adjustment", async () => {
  await fc.assert(
    fc.property(cell, fc.integer({ min: 1, max: 20 }), (start, height) => {
      const point = tapBlock(idle, dim, start, stone, OVERWORLD_RANGE);
      const base = tapAir(
        point,
        cellOf({ ...start, x: start.x + 3, z: start.z + 2 }),
        OVERWORLD_RANGE,
      );
      if (base.kind !== "baseHeight") throw new Error("Expected base height");
      expect(setHeight(base, height)).toHaveProperty("freshEnd", true);
      for (const confirmed of [
        confirmLiveHeight(base),
        confirmTappedSpan(base, OVERWORLD_RANGE),
      ]) {
        expect(confirmed).not.toHaveProperty("freshEnd");
        expect(adjustHeight(confirmed, OVERWORLD_RANGE)).not.toHaveProperty(
          "freshEnd",
        );
        const session = new BuildSession(asPlayerId("p"));
        startAt(session, base.start);
        session.tapAir(base.taps.to, OVERWORLD_RANGE);
        session.confirmBox(confirmed.selection, base.taps);
        expect(session.flow).not.toHaveProperty("freshEnd");
      }
    }),
  );
});
