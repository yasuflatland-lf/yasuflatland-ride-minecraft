import type { Selection } from "../selection";
import { type Shape, shapeOf, stylesFor } from "../shape/shape";
import type { StairContents, StairOp } from "../stairs/contents";
import {
  type FillStyle,
  fillStylesFor,
  type HeightedKind,
} from "../volume/kind";
import { selectedStairRow } from "./stairFlow";
import type { BuildFlow } from "./state";

export type EditRun = "edit" | "terrain";

export type EditEntryId = "cut" | "removeAbove" | "fillBelow" | "copy";
export type BuildEntryId =
  | "fill"
  | "frame"
  | "faces"
  | "walls"
  | Exclude<HeightedKind, "sideCylinderX" | "sideCylinderZ">
  | "sideCylinder";
export type RootEntryId =
  | EditEntryId
  | "stopTerrain"
  | "adjustHeight"
  | StairOp
  | "buildShape"
  | "fill"
  | "cancel";
export type BuildMenuEntryId = BuildEntryId | "back";
/** What a shape-menu (root or build level) entry asks for. */
export type ShapeChoice =
  | { readonly kind: "stairs"; readonly op: StairOp }
  | { readonly kind: "stopTerrain" }
  | { readonly kind: "adjustHeight" }
  | { readonly kind: "openBuild" }
  | { readonly kind: "closeBuild" }
  | { readonly kind: "edit"; readonly id: EditEntryId }
  | { readonly kind: "build"; readonly id: BuildEntryId }
  | { readonly kind: "cancel" };

export type ContentsEntryId = FillStyle | "cancel";
export type TerrainEntryId = "confirm" | "cancel";
export type UtilityEntryId = "stopTerrain" | "copy" | "undo" | "clear";

export type PlacerEntryId =
  | "placeHere"
  | "rotate"
  | "raise"
  | "lower"
  | "chooseStructure"
  | "endPaste"
  | "cancel";
export type PasteEntryId = "pasteHere" | "newCopy" | "endPaste" | "cancel";

export interface MenuEntry<Id extends string = string> {
  id: Id;
  on?: boolean;
}

const HEIGHTED_ENTRIES: readonly BuildEntryId[] = [
  "gable",
  "hip",
  "cylinder",
  "sideCylinder",
  "sphere",
  "cube",
];

export function buildEntries(shape: Shape): MenuEntry<BuildEntryId>[] {
  const extraEntries: readonly BuildEntryId[] =
    shape.kind === "box" || (shape.kind === "rect" && shape.flat === "y")
      ? HEIGHTED_ENTRIES
      : [];
  return [
    ...stylesFor(shape).map((id) => ({ id })),
    ...extraEntries.map((id) => ({ id })),
  ];
}

export function shapeChoiceOf(id: RootEntryId | BuildMenuEntryId): ShapeChoice {
  switch (id) {
    case "stairs":
    case "terrace":
      return { kind: "stairs", op: id };
    case "stopTerrain":
    case "adjustHeight":
    case "cancel":
      return { kind: id };
    case "buildShape":
      return { kind: "openBuild" };
    case "back":
      return { kind: "closeBuild" };
    case "cut":
    case "removeAbove":
    case "fillBelow":
    case "copy":
      return { kind: "edit", id };
    case "fill":
    case "frame":
    case "faces":
    case "walls":
    case "gable":
    case "hip":
    case "cylinder":
    case "sideCylinder":
    case "sphere":
    case "cube":
      return { kind: "build", id };
  }
}

export function shapeMenu(
  flow: BuildFlow,
  running: EditRun | undefined,
): MenuEntry<RootEntryId>[] {
  if (flow.kind !== "selected" || flow.menuLevel !== "root") return [];
  const { min, max } = flow.selection.box;
  const isLine = shapeOf(min, max).kind === "line";
  return [
    ...(running === "terrain" ? [{ id: "stopTerrain" as const }] : []),
    ...(!isLine && flow.rootShown === true
      ? [{ id: "adjustHeight" as const }]
      : []),
    { id: "fill" },
    { id: "cut" },
    ...(isLine ? [] : [{ id: "buildShape" as const }]),
    ...(selectedStairRow(flow)
      ? [{ id: "stairs" as const }, { id: "terrace" as const }]
      : []),
    { id: "removeAbove" },
    { id: "fillBelow" },
    { id: "copy" },
    { id: "cancel" },
  ];
}

export function buildMenu(flow: BuildFlow): MenuEntry<BuildMenuEntryId>[] {
  if (flow.kind !== "selected" || flow.menuLevel !== "build") return [];
  return [
    ...buildEntries(shapeOf(flow.selection.box.min, flow.selection.box.max)),
    { id: "back" },
  ];
}

export function isShapeEntryOffered(
  flow: BuildFlow,
  id: RootEntryId | BuildMenuEntryId,
  running: EditRun | undefined,
): boolean {
  return [...shapeMenu(flow, running), ...buildMenu(flow)].some(
    (entry) => entry.id === id,
  );
}

export function utilityMenu(session: {
  readonly flow: BuildFlow;
  readonly confirmedBox: Selection | undefined;
  readonly hasHistory: boolean;
  readonly runningEdit: EditRun | undefined;
}): MenuEntry<UtilityEntryId>[] {
  const entries: MenuEntry<UtilityEntryId>[] = [];
  if (session.runningEdit === "terrain") entries.push({ id: "stopTerrain" });
  if (session.confirmedBox) entries.push({ id: "copy" });
  if (session.hasHistory) entries.push({ id: "undo" });
  if (session.flow.kind !== "idle" || session.confirmedBox)
    entries.push({ id: "clear" });
  return entries;
}

export function contentsMenu(flow: BuildFlow): MenuEntry<ContentsEntryId>[] {
  return flow.kind === "heightStep"
    ? [
        ...fillStylesFor(flow.heightedKind).map((id) => ({ id })),
        { id: "cancel" },
      ]
    : [];
}

export function stairContentsMenu(
  flow: BuildFlow,
): MenuEntry<StairContents | "cancel">[] {
  return flow.kind === "stairContents" && flow.op === "stairs"
    ? [
        { id: "passage" },
        { id: "fillBelow" },
        { id: "stepsOnly" },
        { id: "cancel" },
      ]
    : [];
}

export function terraceMenu(
  flow: BuildFlow,
): MenuEntry<"confirm" | "cancel">[] {
  return flow.kind === "stairContents" && flow.op === "terrace"
    ? [{ id: "confirm" }, { id: "cancel" }]
    : [];
}

export function terrainMenu(flow: BuildFlow): MenuEntry<TerrainEntryId>[] {
  return flow.kind === "terrainConfirm"
    ? [{ id: "confirm" }, { id: "cancel" }]
    : [];
}

export function placerMenu(hasTarget: boolean): MenuEntry<PlacerEntryId>[] {
  return [
    ...(hasTarget ? [{ id: "placeHere" as const }] : []),
    { id: "rotate" },
    { id: "raise" },
    { id: "lower" },
    { id: "chooseStructure" },
    { id: "endPaste" },
    { id: "cancel" },
  ];
}

export function pasteMenu(hasTarget: boolean): MenuEntry<PasteEntryId>[] {
  return [
    ...(hasTarget ? [{ id: "pasteHere" as const }] : []),
    { id: "newCopy" },
    { id: "endPaste" },
    { id: "cancel" },
  ];
}

export function openBuildMenu(flow: BuildFlow): BuildFlow {
  return flow.kind === "selected" && flow.menuLevel === "root"
    ? Object.freeze({ ...flow, menuLevel: "build" })
    : flow;
}

export function closeBuildMenu(flow: BuildFlow): BuildFlow {
  return flow.kind === "selected" && flow.menuLevel === "build"
    ? Object.freeze({ ...flow, menuLevel: "root" })
    : flow;
}
