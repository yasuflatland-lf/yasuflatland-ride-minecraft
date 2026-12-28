// Everything one player has in the build feature. Every change to the
// selection, clipboard, history, mode, or running edit goes through here.
import type { Cell } from "../shared/cells";
import type { DimensionId, PlayerId } from "../shared/ids";
import { clamp } from "../shared/vec";
import type { Ray } from "./aim/aim";
import { aimedHeight } from "./aim/height";
import type { BlockState } from "./blockState";
import type { BlockTap } from "./blockTap";
import { boxWithHeight, type CellBox, sameBox } from "./box";
import {
  type Clipboard,
  frontOf,
  isBorrowed,
  liftOf,
  ownedStructureOf,
} from "./clipboard/clipboard";
import { turnedFront } from "./clipboard/front";
import { frontPlacement } from "./clipboard/placement";
import type { PasteSpot } from "./clipboard/spot";
import type { EditKind, EditRecord } from "./edit/change";
import { isFillMaterial } from "./edit/guard";
import {
  adjustHeight,
  chooseHeighted,
  confirmLiveHeight,
  confirmTappedSpan,
  enteredBaseHeight,
  setHeight,
  tapAir,
  tapBlock,
} from "./flow/heightFlow";
import {
  closeBuildMenu,
  type EditRun,
  openBuildMenu,
  shapeMenu,
} from "./flow/menu";
import {
  afterPaste,
  beginPasteAim,
  rotatePasteAim,
  tapPasteAim,
} from "./flow/paste";
import { keptSelection, type SelectedFlow } from "./flow/selectedFlow";
import { chooseStairs, fixStairGoal } from "./flow/stairFlow";
import { type BuildFlow, type BuildStart, startOf } from "./flow/state";
import {
  backToAiming,
  cancel,
  stepBackSelection,
  withoutStepBack,
} from "./flow/stepBack";
import { classifyTap, isDeliberate } from "./flow/tapConfirm";
import { type Taps, tapsForBox } from "./flow/taps";
import { chooseTerrain } from "./flow/terrainFlow";
import type { HeightRange } from "./heightRange";
import {
  EMPTY_HISTORY,
  type SnapshotRecord,
  takeLast,
  type UndoEntry,
  type UndoHistory,
  withEntry,
  withPutBack,
} from "./history/history";
import {
  activatesBuildMode,
  type BuildMode,
  MODE_OFF,
  type ModeInput,
  stepMode,
} from "./mode";
import { effectiveTurn, type Facing, oppositeFacing } from "./rotation/facing";
import { NO_TURN, type QuarterTurn } from "./rotation/quarterTurn";
import {
  inDimension,
  type Selection,
  selectionHeightLimit,
  withBox,
} from "./selection";
import { BUILD_SPEC } from "./spec";
import type { StairOp } from "./stairs/contents";
import { staircaseToward } from "./stairs/staircase";
import type { StructureHandle } from "./structure/handle";
import { fitsTerrainLimit, type TerrainOp, terrainArea } from "./terrain/area";
import type { HeightStepKind } from "./volume/kind";

function selectionStart(
  flow: BuildFlow,
  selection: Selection,
  taps: Taps,
): BuildStart {
  const start = startOf(flow);
  const { dimensionId, material } = selection;
  const cell = taps.from;
  return start?.cell === cell &&
    start.dimensionId === dimensionId &&
    start.material === material
    ? start
    : Object.freeze({ dimensionId, cell, material });
}

export type { EditRun } from "./flow/menu";

export function busyMessageOf(
  run: EditRun | undefined,
): "busy" | "busyTerrain" {
  return run === "terrain" ? "busyTerrain" : "busy";
}

type EditRefusal = "busy" | "nothingToUndo";

/** Distinguishes an undo refusal from a history entry. */
export function isEditRefusal(value: unknown): value is EditRefusal {
  return typeof value === "string";
}

export class BuildSession {
  private currentFlow: BuildFlow = { kind: "idle" };
  private currentConfirmedBox: Selection | undefined;
  private heightEdit: { fromConfirmed: boolean } | undefined;
  private currentClipboard: Clipboard | undefined;
  private currentMode: BuildMode = MODE_OFF;
  private history: UndoHistory = EMPTY_HISTORY;
  private readonly released = new Set<StructureHandle>();
  private currentEdit: EditRun | undefined;
  private undoHintTaken = false;

  constructor(readonly playerId: PlayerId) {}

  takeUndoHint(): boolean {
    if (this.undoHintTaken) return false;
    this.undoHintTaken = true;
    return true;
  }

  get flow(): BuildFlow {
    return this.currentFlow;
  }
  get confirmedBox(): Selection | undefined {
    return this.currentConfirmedBox;
  }
  get hasHistory(): boolean {
    return this.history.entries.length > 0;
  }
  private transition(next: BuildFlow): void {
    if (next.kind !== "baseHeight") this.heightEdit = undefined;
    this.currentFlow = next;
    // A tap can arrive before the enter delay expires. Activate build mode
    // so the leave delay also applies to that tap.
    if (activatesBuildMode(next.kind) && !this.currentMode.active)
      this.currentMode = { active: true, streak: 0 };
  }

  tapBlock(
    dimensionId: DimensionId,
    cell: Cell,
    material: BlockState,
    range: HeightRange,
  ): BuildFlow {
    const flow = this.currentFlow;
    const next = tapBlock(flow, dimensionId, cell, material, range);
    if (next !== flow && next.kind === "point1")
      this.currentConfirmedBox = undefined;
    this.transition(next);
    return next;
  }

  tapAir(end: Cell, range: HeightRange): BuildFlow | undefined {
    const next = tapAir(this.currentFlow, end, range);
    if (next === this.currentFlow) return undefined;
    this.transition(next);
    return next;
  }

  private confirmHeight(next: SelectedFlow): boolean {
    if (this.heightEdit?.fromConfirmed)
      this.currentConfirmedBox = next.selection;
    this.transition(next);
    return true;
  }

  confirmLiveHeight(): boolean {
    if (this.currentFlow.kind !== "baseHeight") return false;
    return this.confirmHeight(confirmLiveHeight(this.currentFlow));
  }

  aimHeight(ray: Ray, range: HeightRange): boolean {
    const flow = this.currentFlow;
    if (
      flow.kind === "baseHeight" ||
      (flow.kind === "heightStep" && !flow.heightLocked)
    ) {
      this.transition(setHeight(flow, aimedHeight(flow, ray, range)));
      return true;
    }
    return false;
  }

  adjustHeight(range: HeightRange): boolean {
    const flow = this.currentFlow;
    const next = adjustHeight(flow, range);
    const entered = enteredBaseHeight(flow, next);
    if (entered && next.kind === "baseHeight") {
      const confirmed = this.currentConfirmedBox;
      this.heightEdit = {
        fromConfirmed:
          confirmed !== undefined &&
          inDimension(confirmed, next.selection.dimensionId) &&
          sameBox(confirmed.box, next.selection.box),
      };
    }
    this.transition(next);
    return entered;
  }

  openSelectionMenu() {
    const flow = this.currentFlow;
    if (flow.kind !== "selected" || flow.menuLevel !== "root") return [];
    const entries = shapeMenu(flow, this.runningEdit);
    this.transition(
      Object.freeze({ ...withoutStepBack(flow), rootShown: true }),
    );
    return entries;
  }

  openBuildMenu(): boolean {
    const flow = this.currentFlow;
    const next = openBuildMenu(flow);
    this.transition(next);
    return next !== flow;
  }

  closeBuildMenu(): boolean {
    const flow = this.currentFlow;
    const next = closeBuildMenu(flow);
    this.transition(next);
    return next !== flow;
  }

  chooseHeighted(kind: HeightStepKind, range: HeightRange) {
    const result = chooseHeighted(this.currentFlow, kind, range);
    if ("refused" in result) return result;
    this.transition(result.flow);
    return { material: result.flow.start.material };
  }

  chooseStairs(op: StairOp): "noSelection" | "fillMaterialRefused" | undefined {
    const next = chooseStairs(this.currentFlow, op);
    if (next === this.currentFlow || next.kind !== "stairAim")
      return "noSelection";
    if (op === "stairs" && !isFillMaterial(next.start.material))
      return "fillMaterialRefused";
    this.transition(next);
  }

  tapStairGoal(
    tap: BlockTap,
    quietTicks: number,
  ): "set" | "confirm" | "ignored" | "noGoal" {
    const flow = this.currentFlow;
    if (flow.kind !== "stairAim") return "ignored";
    switch (classifyTap(flow.goalTap, tap, quietTicks)) {
      case "ignore":
        return "ignored";
      case "confirm":
        return this.confirmStairGoal(quietTicks);
      case "set":
        if (
          tap.dimensionId !== flow.start.dimensionId ||
          !staircaseToward(flow.row, tap.cell)
        )
          return "noGoal";
        this.transition(Object.freeze({ ...flow, goalTap: tap }));
        return "set";
    }
  }

  confirmStairGoal(quietTicks: number): "confirm" | "ignored" | "noGoal" {
    const flow = this.currentFlow;
    if (flow.kind !== "stairAim") return "ignored";
    if (!flow.goalTap) return "noGoal";
    if (!isDeliberate(quietTicks)) return "ignored";
    const staircase = staircaseToward(flow.row, flow.goalTap.cell);
    if (!staircase) return "noGoal";
    this.transition(fixStairGoal(flow, staircase));
    return "confirm";
  }

  chooseTerrain(
    op: TerrainOp,
    rangeOf: (dimensionId: DimensionId) => HeightRange,
  ) {
    const flow = this.currentFlow;
    if (flow.kind !== "selected") return { refused: "noSelection" } as const;
    if (op === "fillBelow" && !isFillMaterial(flow.selection.material))
      return { refused: "fillMaterialRefused" } as const;
    const area = terrainArea(flow.selection.box, flow.taps);
    if (!fitsTerrainLimit(op, area, rangeOf(flow.selection.dimensionId)))
      return {
        refused: "tooLarge",
        area,
        dimensionId: flow.selection.dimensionId,
      } as const;
    this.transition(chooseTerrain(flow, op));
  }

  backToAiming(): boolean {
    const flow = this.currentFlow;
    const next = backToAiming(flow);
    this.transition(next);
    return next !== flow;
  }

  stepBack() {
    const step = stepBackSelection(this.currentFlow);
    if (!step) return undefined;
    this.transition(step.flow);
    return step.cleared;
  }

  confirmTappedSpan(range: HeightRange): boolean {
    if (this.currentFlow.kind !== "baseHeight") return false;
    return this.confirmHeight(confirmTappedSpan(this.currentFlow, range));
  }

  retainRotatedSelection(box: CellBox, range: HeightRange): void {
    const flow = this.currentFlow;
    if (flow.kind !== "selected") return;
    this.transition(withoutStepBack(flow));
    this.replaceSelection(
      withBox(flow.selection, box),
      tapsForBox(box, flow.taps),
      range,
    );
  }

  replaceSelection(selection: Selection, taps: Taps, range: HeightRange): void {
    const flow = this.currentFlow;
    if (flow.kind === "baseHeight") {
      this.transition(
        Object.freeze({
          kind: "baseHeight",
          selection,
          start: selectionStart(flow, selection, taps),
          taps,
          baseBox: boxWithHeight(selection.box, 1),
          liveHeight: clamp(
            flow.liveHeight,
            1,
            selectionHeightLimit(selection.box, range),
          ),
        }),
      );
    } else if (flow.kind === "selected") {
      this.transition(
        Object.freeze({
          ...flow,
          selection,
          start: selectionStart(flow, selection, taps),
          taps,
        }),
      );
    } else return;
    if (
      this.currentConfirmedBox &&
      inDimension(this.currentConfirmedBox, selection.dimensionId)
    )
      this.currentConfirmedBox = selection;
  }
  confirmBox(selection: Selection, taps?: Taps): void {
    this.currentConfirmedBox = selection;
    this.transition(
      taps
        ? keptSelection({
            selection,
            start: selectionStart(this.currentFlow, selection, taps),
            taps,
          })
        : cancel(),
    );
  }

  private replaceClipboard(clipboard: Clipboard): void {
    const previous = ownedStructureOf(this.currentClipboard);
    this.currentClipboard = clipboard;
    if (previous !== undefined && previous !== ownedStructureOf(clipboard))
      this.released.add(previous);
  }

  loadStructure(
    clipboard: Clipboard,
    spot: PasteSpot | undefined,
  ): "loaded" | "busy" {
    if (this.isEditing) return "busy";
    this.clearSelection();
    this.replaceClipboard(clipboard);
    this.transition(beginPasteAim(spot));
    return "loaded";
  }

  settleFront(handle: StructureHandle, front: Facing): boolean {
    const clipboard = this.currentClipboard;
    if (
      clipboard?.contents.kind !== "borrowed" ||
      !clipboard.contents.reading ||
      clipboard.contents.handle !== handle
    )
      return false;
    this.currentClipboard = {
      ...clipboard,
      facing: oppositeFacing(front),
      contents: { ...clipboard.contents, reading: false },
    };
    return true;
  }

  completeCopy(selection: Selection, clipboard: Clipboard): void {
    this.replaceClipboard(clipboard);
    this.confirmBox(selection);
    this.transition(beginPasteAim());
  }

  resumePasteAim(): boolean {
    if (
      !this.currentClipboard ||
      (this.currentFlow.kind !== "idle" && this.currentFlow.kind !== "selected")
    )
      return false;
    this.transition(beginPasteAim());
    return true;
  }

  standPaste(spot: PasteSpot): boolean {
    if (
      this.currentFlow.kind !== "pasteAim" ||
      this.currentClipboard?.placement.kind !== "front"
    )
      return false;
    this.transition(Object.freeze({ ...this.currentFlow, spot }));
    return true;
  }

  tapPaste(
    tap: BlockTap,
    quietTicks: number,
    facing: Facing,
  ): "set" | "confirm" | "ignored" {
    const flow = this.currentFlow;
    if (flow.kind !== "pasteAim") return "ignored";
    const decision = classifyTap(flow.spot, tap, quietTicks);
    if (decision === "ignore") return "ignored";
    if (decision === "set") this.transition(tapPasteAim(flow, tap, facing));
    return decision;
  }

  pasted(): void {
    if (this.currentFlow.kind === "pasteAim")
      this.transition(afterPaste(this.currentFlow));
  }

  rotatePaste(): boolean {
    if (this.currentFlow.kind !== "pasteAim") return false;
    const clipboard = this.currentClipboard;
    if (clipboard && isBorrowed(clipboard)) {
      this.currentClipboard = {
        ...clipboard,
        facing: oppositeFacing(turnedFront(frontOf(clipboard))),
      };
    } else this.transition(rotatePasteAim(this.currentFlow));
    return true;
  }

  liftPaste(delta: 1 | -1): boolean {
    const clipboard = this.currentClipboard;
    if (
      this.currentFlow.kind !== "pasteAim" ||
      !clipboard ||
      !isBorrowed(clipboard)
    )
      return false;
    const limit = BUILD_SPEC.placeLiftLimit;
    this.currentClipboard = {
      ...clipboard,
      placement: frontPlacement(
        clamp(liftOf(clipboard) + delta, -limit, limit),
      ),
    };
    return true;
  }

  get pasteTurn(): QuarterTurn {
    return this.currentClipboard && this.currentFlow.kind === "pasteAim"
      ? effectiveTurn(
          this.currentClipboard.facing,
          this.currentFlow.spot?.facing ?? this.currentClipboard.facing,
          this.currentFlow.manualTurn,
        )
      : NO_TURN;
  }

  startNewCopy(): boolean {
    if (this.currentFlow.kind !== "pasteAim") return false;
    this.clearSelection();
    return true;
  }

  clearClipboard(): void {
    const previous = ownedStructureOf(this.currentClipboard);
    this.currentClipboard = undefined;
    if (previous !== undefined) this.released.add(previous);
  }

  /** Ending paste also discards the copied selection (ADR 0203). */
  endPasting(): void {
    this.clearSelection();
    this.clearClipboard();
  }

  leaveBuildMode(): void {
    this.endPasting();
  }

  get clipboard(): Clipboard | undefined {
    return this.currentClipboard;
  }

  get isInBuildMode(): boolean {
    return this.currentMode.active;
  }

  get runningEdit(): EditRun | undefined {
    return this.currentEdit;
  }

  get isEditing(): boolean {
    return this.runningEdit !== undefined;
  }

  clearSelection(): void {
    if (this.currentFlow.kind !== "idle") this.transition(cancel());
    this.currentConfirmedBox = undefined;
  }

  /** Returns whether build mode turned on or off. */
  tickMode(input: ModeInput): boolean {
    const was = this.currentMode.active;
    this.currentMode = stepMode(this.currentMode, input);
    return this.currentMode.active !== was;
  }

  /** Marks an edit as running; "busy" if one already is. */
  beginEdit(run: EditRun = "edit"): "busy" | undefined {
    if (this.isEditing) return "busy";
    this.currentEdit = run;
    return undefined;
  }

  abortEdit(): void {
    this.currentEdit = undefined;
  }

  finishEdit(record: EditRecord, kind: EditKind): void {
    this.currentEdit = undefined;
    if (kind === "undoable") this.addHistory({ kind: "cells", record });
  }

  recordSnapshot(snapshot: SnapshotRecord): void {
    this.addHistory({ kind: "snapshot", snapshot });
  }

  private addHistory(entry: UndoEntry): void {
    const { history, dropped } = withEntry(
      this.history,
      entry,
      BUILD_SPEC.undoDepth,
    );
    this.history = history;
    for (const handle of dropped) this.released.add(handle);
  }

  clearHistory(): void {
    for (const entry of this.history.entries) {
      if (entry.kind === "snapshot") this.released.add(entry.snapshot.handle);
    }
    this.history = EMPTY_HISTORY;
  }

  drainReleased(): StructureHandle[] {
    if (this.released.size === 0) return [];
    // A handle can be retained again before the repository drains the update.
    const clipboard = ownedStructureOf(this.currentClipboard);
    if (clipboard !== undefined) this.released.delete(clipboard);
    for (const entry of this.history.entries) {
      if (entry.kind === "snapshot")
        this.released.delete(entry.snapshot.handle);
    }
    const handles = [...this.released];
    this.released.clear();
    return handles;
  }

  putBackUndo(entry: UndoEntry): void {
    this.history = withPutBack(this.history, entry);
  }

  /** The last entry, removed from the history, or a refusal ("busy" while editing). */
  takeUndo(): UndoEntry | "busy" | "nothingToUndo" {
    if (this.isEditing) return "busy";
    const { entry, rest } = takeLast(this.history);
    if (!entry) return "nothingToUndo";
    this.history = rest;
    return entry;
  }
}
