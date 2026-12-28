import type {
  BuildMessageId,
  BuildMode,
  BuildNotice,
} from "../../application/build/ports/feedback";

import type { PressRole } from "../../domain/build/flow/press";

export const BUILD_NAMESPACE = "yasu_build";
export const buildId = (name: string): string => `${BUILD_NAMESPACE}:${name}`;
export const GHOST_BLOCK_TYPE = buildId("ghost_block");
export const TAP_TARGET_TYPE = buildId("tap_target");
export const STRUCTURE_PLACER_TYPE = buildId("structure_placer");
export const SELECTION_WAND_TYPE = buildId("selection_wand");
export const PASTE_ROTATE_TYPE = buildId("paste_rotate");
export const PASTE_PLACE_TYPE = buildId("paste_place");
export const SPAWN_GLASS_TYPE = buildId("spawn_glass");
export const BUILD_UNDO_TYPE = buildId("build_undo");

export const TOOLBOX_BUILD_ITEMS = [
  SELECTION_WAND_TYPE,
  PASTE_ROTATE_TYPE,
  PASTE_PLACE_TYPE,
  STRUCTURE_PLACER_TYPE,
  BUILD_UNDO_TYPE,
  SPAWN_GLASS_TYPE,
] as const;

export function buildItemRole(
  typeId: string | undefined,
): PressRole | undefined {
  if (typeId === STRUCTURE_PLACER_TYPE) return "placer";
  if (typeId === SELECTION_WAND_TYPE) return "wand";
  if (typeId === BUILD_UNDO_TYPE) return "undo";
  if (typeId === PASTE_ROTATE_TYPE) return "pasteRotate";
  if (typeId === PASTE_PLACE_TYPE) return "pastePlace";
}

export const BUILD_MESSAGE: Readonly<
  Record<
    | BuildMessageId
    | BuildNotice["notice"]
    | "heightAimSize"
    | "heightSize"
    | "pasteInactive"
    | BuildMode["kind"]
    | "sneakingPrefix"
    | "undoHint",
    string
  >
> = {
  cutRestored: "yasu_build.message.cut_restored",
  cutIncomplete: "yasu_build.message.cut_incomplete",
  removing: "yasu_build.message.removing",
  building: "yasu_build.message.building",
  pasteInactive: "yasu_build.message.paste_inactive",
  structureNotFound: "yasu_build.message.structure_not_found",
  structureReading: "yasu_build.message.structure_reading",
  placeReading: "yasu_build.message.place_reading",
  placeShown: "yasu_build.message.place_shown",
  placeHidden: "yasu_build.message.place_hidden",
  pasteReady: "yasu_build.message.paste_ready",
  pasteAimed: "yasu_build.message.paste_aimed",
  sneakingPrefix: "yasu_build.message.sneaking_prefix",
  pasteTapPosition: "yasu_build.message.paste_tap_position",
  placeTapPosition: "yasu_build.message.place_tap_position",
  heightSize: "yasu_build.message.height_size",
  heightAimSize: "yasu_build.message.height_aim_size",
  pointSet: "yasu_build.message.point_set",
  endSet: "yasu_build.message.end_set",
  heightAim: "yasu_build.message.height_aim",
  stairTapGoal: "yasu_build.message.stair_tap_goal",
  noStairGoal: "yasu_build.message.no_stair_goal",
  fillMaterialRefused: "yasu_build.message.fill_material_refused",
  materialRefused: "yasu_build.message.material_refused",
  endCleared: "yasu_build.message.end_cleared",
  startCleared: "yasu_build.message.start_cleared",
  selectionCleared: "yasu_build.message.selection_cleared",
  noSelection: "yasu_build.message.no_selection",
  tooLarge: "yasu_build.message.too_large",
  roofAboveWorld: "yasu_build.message.roof_above_world",
  busyTerrain: "yasu_build.message.busy_terrain",
  busy: "yasu_build.message.busy",
  noGround: "yasu_build.message.no_ground",
  noClipboard: "yasu_build.message.no_clipboard",
  spawnGlassRefused: "yasu_build.message.spawn_glass_refused",
  nothingToUndo: "yasu_build.message.nothing_to_undo",
  pasteFailed: "yasu_build.message.paste_failed",
  pasteIncomplete: "yasu_build.message.paste_incomplete",
  pasteBlocked: "yasu_build.message.paste_blocked",
  rotateTooLarge: "yasu_build.message.rotate_too_large",
  rotateBlocked: "yasu_build.message.rotate_blocked",
  rotateFailed: "yasu_build.message.rotate_failed",
  rotateIncomplete: "yasu_build.message.rotate_incomplete",
  rotateDone: "yasu_build.message.rotate_done",
  copyUnreadable: "yasu_build.message.copy_unreadable",
  copied: "yasu_build.message.copied",
  editDone: "yasu_build.message.edit_done",
  terrainWaiting: "yasu_build.message.terrain_waiting",
  terrainProgress: "yasu_build.message.terrain_progress",
  terrainDone: "yasu_build.message.terrain_done",
  terrainDimensionEnd: "yasu_build.message.terrain_dimension_end",
  terrainIdleEnd: "yasu_build.message.terrain_idle_end",
  editDoneCount: "yasu_build.message.edit_done_count",
  undoFailed: "yasu_build.message.undo_failed",
  undoDone: "yasu_build.message.undo_done",
  undoDonePartial: "yasu_build.message.undo_done_partial",
  undoHint: "yasu_build.message.undo_hint",
};

export const STRUCTURES_EVENT = buildId("structures");
export const LIST_STRUCTURES_EVENT = buildId("list_structures");

export const BUILD_FORM = {
  placerTitle: "yasu_build.form.placer_title",
  placerLift: "yasu_build.form.placer_lift",
  placeHere: "yasu_build.form.place_here",
  rotate: "yasu_build.form.rotate",
  raise: "yasu_build.form.raise",
  lower: "yasu_build.form.lower",
  chooseStructure: "yasu_build.form.choose_structure",
  pickStructureTitle: "yasu_build.form.pick_structure_title",
  structurePack: "yasu_build.form.structure_pack",
  structurePackBody: "yasu_build.form.structure_pack_body",
  packsDropped: "yasu_build.form.packs_dropped",
  typeName: "yasu_build.form.type_name",
  typeNameLabel: "yasu_build.form.type_name_label",
  adjustHeight: "yasu_build.form.adjust_height",
  buildShape: "yasu_build.form.build_shape",
  buildShapeTitle: "yasu_build.form.build_shape_title",
  back: "yasu_build.form.back",
  shapeTitle: "yasu_build.form.shape_title",
  roofTitle: "yasu_build.form.roof_title",
  stairs: "yasu_build.form.stairs",
  terrace: "yasu_build.form.terrace",
  terraceTitle: "yasu_build.form.terrace_title",
  terraceBody: "yasu_build.form.terrace_body",
  stairContentsTitle: "yasu_build.form.stair_contents_title",
  stairPassage: "yasu_build.form.stair_passage",
  stairFillBelow: "yasu_build.form.stair_fill_below",
  stepsOnly: "yasu_build.form.stair_steps_only",
  utilityTitle: "yasu_build.form.title",
  frame: "yasu_build.form.frame",
  faces: "yasu_build.form.faces",
  walls: "yasu_build.form.walls",
  gable: "yasu_build.form.gable",
  hip: "yasu_build.form.hip",
  sideCylinder: "yasu_build.form.side_cylinder",
  cylinder: "yasu_build.form.cylinder",
  sphere: "yasu_build.form.sphere",
  cube: "yasu_build.form.cube",
  tube: "yasu_build.form.tube",
  fillBelow: "yasu_build.form.fill_below",
  fillBelowTitle: "yasu_build.form.fill_below_title",
  fillBelowBody: "yasu_build.form.fill_below_body",
  stopTerrain: "yasu_build.form.stop_terrain",
  removeAbove: "yasu_build.form.remove_above",
  removeAboveTitle: "yasu_build.form.remove_above_title",
  removeAboveBody: "yasu_build.form.remove_above_body",
  confirm: "yasu_build.form.confirm",
  cut: "yasu_build.form.cut",
  solidTitle: "yasu_build.form.solid_title",
  hollow: "yasu_build.form.hollow",
  cancel: "yasu_build.form.cancel",

  fill: "yasu_build.form.fill",
  copy: "yasu_build.form.copy",
  endPaste: "yasu_build.form.end_paste",
  pasteHere: "yasu_build.form.paste_here",
  newCopy: "yasu_build.form.new_copy",
  undo: "yasu_build.form.undo",
  clear: "yasu_build.form.clear_selection",
} as const;
