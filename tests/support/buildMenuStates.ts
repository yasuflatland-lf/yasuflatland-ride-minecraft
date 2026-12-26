import * as fc from "fast-check";
import { blockStateOf } from "../../src/domain/build/blockState";
import { borrowedClipboard } from "../../src/domain/build/clipboard/clipboard";
import { isRoofKind } from "../../src/domain/build/roof/roof";
import type { Selection } from "../../src/domain/build/selection";
import type { BuildSession } from "../../src/domain/build/session";
import { structureHandle } from "../../src/domain/build/structure/handle";
import { cellOf } from "../../src/domain/shared/cells";
import { blockCoordinate } from "./arbitraries";
import { holdClipboard, structureClipboard } from "./buildClipboard";
import {
  enterHeightStep,
  enterStairContents,
  enterTerrainConfirm,
  selectBetween,
  startAt,
} from "./buildSession";

const shapes = ["line", "rect", "wallX", "wallZ", "box", "single"] as const;
const heights = [
  "gable",
  "hip",
  "cube",
  "cylinder",
  "sphere",
  "sideCylinderX",
  "sideCylinderZ",
] as const;
const flags = [false, true];
const ranges = [
  [-64, 319],
  [0, 127],
  [0, 255],
  [-32, 255],
  [0, 511],
] as const;
function* menuFamilies() {
  for (const shape of shapes) {
    yield { kind: "selected", shape, level: "root" } as const;
    // Lines offer Fill directly and have no Build shape button.
    if (shape !== "line")
      yield { kind: "selected", shape, level: "build" } as const;
  }
  for (const height of heights)
    for (const tall of flags)
      yield { kind: "heightStep", height, tall } as const;
  for (const kind of ["stairs", "terrace", "own", "borrowed"] as const)
    yield { kind };
  for (const page of ["direct", "picker", "pack", "typed"] as const)
    yield { kind: "structure", page } as const;
  for (const kind of ["fillBelow", "removeAbove"] as const)
    for (const [minY, maxY] of ranges) yield { kind, range: { minY, maxY } };
  for (const history of flags)
    for (const confirmed of flags)
      for (const aiming of flags)
        for (const clipboard of flags)
          yield {
            kind: "utility",
            history,
            confirmed,
            aiming,
            clipboard,
          } as const;
}

const families = [...menuFamilies()];
const span = fc.integer({ min: 1, max: 8 });
export const menuState = fc.record({
  family: fc.constantFrom(...families),
  x: blockCoordinate(20),
  width: span,
  depth: span,
  rise: span,
  shown: fc.boolean(),
  atCeiling: fc.boolean(),
  stairRoof: fc.boolean(),
  history: fc.boolean(),
});
export type MenuState =
  typeof menuState extends fc.Arbitrary<infer T> ? T : never;
export const menuExamples: MenuState[] = families.flatMap((family) => {
  const example = {
    family,
    x: 0,
    width: 3,
    depth: 5,
    rise: 2,
    shown: false,
    stairRoof: true,
    history: false,
    atCeiling: family.kind === "fillBelow" && family.range.maxY === 319,
  };
  return family.kind === "selected" &&
    family.level === "root" &&
    family.shape !== "line"
    ? [example, { ...example, shown: true }]
    : [example];
});

export function addHistory(
  session: BuildSession,
  { dimensionId, material, box }: Selection,
) {
  session.finishEdit(
    {
      dimensionId,
      changes: [{ cell: box.min, before: material, after: material }],
    },
    "undoable",
  );
}

export function prepareMenuState(
  session: BuildSession,
  selection: Selection,
  input: MenuState,
) {
  const { family: f, x, width, depth, rise } = input;
  const { dimensionId, material, box } = selection;
  const from = cellOf({ ...box.min, x });
  const line = cellOf({ ...from, x: x + width });
  const rect = cellOf({ ...line, z: line.z + depth });
  const top = cellOf({ ...rect, y: rect.y + rise });
  const corners = { dimensionId, material, from };
  const clipboard = () => structureClipboard(box, () => material);
  session.clearSelection();
  switch (f.kind) {
    case "utility":
      if (f.confirmed) session.confirmBox(selection);
      if (f.clipboard) holdClipboard(session, clipboard());
      if (f.history) addHistory(session, selection);
      if (f.aiming) startAt(session, { dimensionId, material, cell: from });
      break;
    case "selected": {
      const to = {
        line,
        rect,
        wallX: { ...top, x },
        wallZ: { ...top, z: from.z },
        box: top,
        single: from,
      }[f.shape];
      selectBetween(session, { ...corners, to });
      if (input.shown) session.openSelectionMenu();
      if (f.level === "build" && !session.openBuildMenu())
        throw new Error("Expected build level");
      break;
    }
    case "heightStep": {
      const stairs = blockStateOf("minecraft:oak_stairs", {
        weirdo_direction: 0,
        upside_down_bit: false,
      });
      selectBetween(session, {
        ...corners,
        to: f.tall ? top : rect,
        material: isRoofKind(f.height) && input.stairRoof ? stairs : material,
      });
      if (enterHeightStep(session, f.height).heightedKind !== f.height)
        throw new Error(`Expected ${f.height}`);
      break;
    }
    case "stairs":
    case "terrace":
      selectBetween(session, { ...corners, to: line });
      enterStairContents(
        session,
        f.kind,
        cellOf({ ...top, x, z: top.z + rise }),
      );
      break;
    case "fillBelow":
    case "removeAbove":
      selectBetween(session, {
        ...corners,
        from: input.atCeiling ? { ...top, y: f.range.maxY } : top,
        to: from,
        range: f.range,
      });
      enterTerrainConfirm(session, f.kind);
      break;
    case "own":
      session.completeCopy(selection, clipboard());
      if (input.history) addHistory(session, selection);
      break;
    case "borrowed":
      session.loadStructure(
        borrowedClipboard({
          name: structureHandle("house:cabin"),
          size: { x: width, y: rise, z: depth },
          front: "south",
          lift: rise,
        }),
        undefined,
      );
      break;
    case "structure":
      selectBetween(session, { ...corners, to: rect });
      break;
  }
  return session.flow;
}
