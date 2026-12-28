import { isBorrowed } from "../../domain/build/clipboard/clipboard";
import {
  type BuildEntryId,
  buildMenu,
  contentsMenu,
  type EditEntryId,
  type MenuEntry,
  pasteMenu,
  placerMenu,
  type RootEntryId,
  shapeChoiceOf,
  shapeMenu,
  stairContentsMenu,
  type TerrainEntryId,
  terraceMenu,
  terrainMenu,
  type UtilityEntryId,
  utilityMenu,
} from "../../domain/build/flow/menu";
import type { BuildFlow } from "../../domain/build/flow/state";
import type { BuildSessionRepository } from "../../domain/build/sessionRepository";
import { TERRACE_ROLES } from "../../domain/build/stairs/contents";
import { stairCellCount } from "../../domain/build/stairs/roles";
import {
  type TerrainOp,
  terrainArea,
  terrainEditBox,
  terrainSides,
} from "../../domain/build/terrain/area";
import type { PlayerId } from "../../domain/shared/ids";
import type { ChooseBoxStep } from "./chooseBoxStep";
import type { ChooseHeighted } from "./chooseHeighted";
import type { ChooseSideCylinder } from "./chooseSideCylinder";
import type { ChooseStairs } from "./chooseStairs";
import type { ChooseTerrain } from "./chooseTerrain";
import type { ClearSelection } from "./clearSelection";
import type { ConfirmHeighted } from "./confirmHeighted";
import type { ConfirmShape } from "./confirmShape";
import type { ConfirmStairs, ConfirmTerrace } from "./confirmStairs";
import type { ConfirmTerrain } from "./confirmTerrain";
import type { CopySelection } from "./copySelection";
import type { EndPasting } from "./endPasting";
import type { LiftPlacement } from "./liftPlacement";
import type { ListStructures } from "./listStructures";
import type { LoadStructure } from "./loadStructure";
import type { OpenSelectionMenu } from "./openSelectionMenu";
import type { BuildBlockWorld } from "./ports/blocks";
import type { BuildFeedback } from "./ports/feedback";
import type { PressPasteAim } from "./pressPasteAim";
import type { RotatePasteAim } from "./rotatePasteAim";
import type { StopTerrain } from "./stopTerrain";
import type { UndoEdit } from "./undoEdit";

function isOffered<Id extends string>(
  entries: MenuEntry<Id>[],
  entryId: string | undefined,
): entryId is Id {
  return entries.some((entry) => entry.id === entryId);
}

export type MenuStep =
  | "root"
  | "build"
  | "contents"
  | "terrainConfirm"
  | "structurePicker"
  | "placer"
  | "done";

export interface TerrainConfirmForm {
  op: TerrainOp;
  entries: MenuEntry<TerrainEntryId>[];
  sides: { x: number; z: number };
  minY: number;
  maxY: number;
}

export interface MenuCases {
  confirmPaste: Pick<PressPasteAim, "hasTarget" | "confirm">;
  rotatePaste: Pick<RotatePasteAim, "execute">;
  listStructures: Pick<ListStructures, "firstStep" | "rowsOf">;
  liftPlacement: Pick<LiftPlacement, "execute">;
  loadStructure: Pick<LoadStructure, "execute">;
  openSelectionMenu: Pick<OpenSelectionMenu, "execute">;
  chooseBoxStep: Pick<ChooseBoxStep, "execute">;
  confirmShape: Pick<ConfirmShape, "execute">;
  chooseHeighted: Pick<ChooseHeighted, "execute">;
  chooseSideCylinder: Pick<ChooseSideCylinder, "execute">;
  confirmHeighted: Pick<ConfirmHeighted, "execute">;
  chooseStairs: Pick<ChooseStairs, "execute">;
  confirmTerrace: Pick<ConfirmTerrace, "execute">;
  confirmStairs: Pick<ConfirmStairs, "execute">;
  chooseTerrain: Pick<ChooseTerrain, "execute">;
  stopTerrain: Pick<StopTerrain, "execute">;
  confirmTerrain: Pick<ConfirmTerrain, "execute">;
  copy: Pick<CopySelection, "execute">;
  endPasting: Pick<EndPasting, "execute">;
  undo: Pick<UndoEdit, "execute">;
  clear: Pick<ClearSelection, "execute">;
}

export class MenuChoices {
  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly cases: MenuCases,
    private readonly ui: {
      blocks: Pick<BuildBlockWorld, "heightRange">;
      feedback: Pick<BuildFeedback, "showMessage">;
      currentTick(): number;
      refreshAfterPaste(playerId: PlayerId): void;
      refresh(playerId: PlayerId, tick?: number): void;
    },
  ) {}

  openShapeMenu(playerId: PlayerId, tick: number): MenuEntry<RootEntryId>[] {
    const session = this.repo.get(playerId);
    const flow = session?.flow;
    if (session && flow?.kind === "selected" && flow.menuLevel === "build") {
      session.closeBuildMenu();
      this.ui.refresh(playerId, tick);
    }
    return this.cases.openSelectionMenu.execute({ playerId });
  }

  chooseShape(
    playerId: PlayerId,
    entryId: string | undefined,
    tick: number,
  ): MenuStep {
    return this.tryChooseShape(playerId, entryId, tick) ?? "done";
  }

  // The test hook reports whether the entry was offered even when the menu ends.
  tryChooseShape(
    playerId: PlayerId,
    entryId: string | undefined,
    tick: number,
  ): MenuStep | undefined {
    const session = this.repo.get(playerId);
    if (!session) return undefined;
    const { flow } = session;
    if (
      !isOffered(
        [...shapeMenu(flow, session.runningEdit), ...buildMenu(flow)],
        entryId,
      )
    )
      return undefined;

    const choice = shapeChoiceOf(entryId);
    switch (choice.kind) {
      case "stopTerrain":
        this.cases.stopTerrain.execute({ playerId, reason: "menu" });
        break;
      case "stairs":
        this.cases.chooseStairs.execute({ playerId, op: choice.op });
        break;
      case "adjustHeight":
        if (
          flow.kind === "selected" &&
          session.adjustHeight(
            this.ui.blocks.heightRange(flow.selection.dimensionId),
          )
        )
          this.ui.feedback.showMessage(playerId, { message: "heightAim" });
        break;
      case "openBuild":
        session.openBuildMenu();
        this.ui.refresh(playerId, tick);
        return "build";
      case "closeBuild":
        session.closeBuildMenu();
        this.ui.refresh(playerId, tick);
        return "root";
      case "edit":
        this.dispatchEditEntry(choice.id, playerId);
        break;
      case "build":
        this.dispatchBuildEntry(choice.id, playerId);
        break;
      case "cancel":
        this.cases.clear.execute({ playerId });
        break;
      default: {
        const exhaustive: never = choice;
        return exhaustive;
      }
    }
    const next = this.repo.get(playerId)?.flow;
    if (next?.kind === "terrainConfirm") return "terrainConfirm";
    if (next?.kind === "heightStep" && next.heightLocked) return "contents";
    return "done";
  }

  chooseContents(playerId: PlayerId, entryId: string | undefined): boolean {
    const session = this.repo.get(playerId);
    if (!session || !isOffered(contentsMenu(session.flow), entryId))
      return false;
    if (entryId === "cancel") session.backToAiming();
    else this.cases.confirmHeighted.execute({ playerId, fill: entryId });
    return true;
  }

  openStairMenu(flow: Extract<BuildFlow, { kind: "stairContents" }>) {
    const { op } = flow;
    if (op === "stairs") return { op, entries: stairContentsMenu(flow) };
    const range = this.ui.blocks.heightRange(flow.start.dimensionId);
    return {
      op,
      entries: terraceMenu(flow),
      count: stairCellCount(flow.staircase, TERRACE_ROLES, range),
    };
  }

  chooseStairContents(
    playerId: PlayerId,
    entryId: string | undefined,
  ): boolean {
    const session = this.repo.get(playerId);
    if (!session || !isOffered(stairContentsMenu(session.flow), entryId))
      return false;
    const flow = session.flow;
    if (entryId !== "cancel")
      this.cases.confirmStairs.execute({ playerId, contents: entryId });
    if (this.repo.get(playerId)?.flow === flow) session.backToAiming();
    return true;
  }

  chooseTerrace(playerId: PlayerId, entryId: string | undefined): boolean {
    const session = this.repo.get(playerId);
    if (!session || !isOffered(terraceMenu(session.flow), entryId))
      return false;
    const flow = session.flow;
    if (entryId !== "cancel") this.cases.confirmTerrace.execute({ playerId });
    if (this.repo.get(playerId)?.flow === flow) session.backToAiming();
    return true;
  }

  openTerrainConfirm(playerId: PlayerId): TerrainConfirmForm | undefined {
    const flow = this.repo.get(playerId)?.flow;
    if (flow?.kind !== "terrainConfirm") return undefined;
    const area = terrainArea(flow.selection.box, flow.taps);
    const range = this.ui.blocks.heightRange(flow.selection.dimensionId);
    const box = terrainEditBox(flow.op, area, range);
    if (!box) {
      this.chooseTerrain(playerId, "confirm");
      return undefined;
    }
    return {
      op: flow.op,
      entries: terrainMenu(flow),
      sides: terrainSides(area),
      minY: box.min.y,
      maxY: box.max.y,
    };
  }

  chooseTerrain(playerId: PlayerId, entryId: string | undefined): boolean {
    const session = this.repo.get(playerId);
    if (!session || !isOffered(terrainMenu(session.flow), entryId))
      return false;
    if (entryId === "cancel") session.backToAiming();
    else this.cases.confirmTerrain.execute({ playerId });
    return true;
  }

  openUtility(playerId: PlayerId): "root" | MenuEntry<UtilityEntryId>[] {
    const session = this.repo.get(playerId);
    if (session?.flow.kind === "selected") return "root";
    return session ? utilityMenu(session) : [];
  }

  chooseUtility(playerId: PlayerId, entryId: string | undefined): boolean {
    const session = this.repo.get(playerId);
    if (!session || !isOffered(utilityMenu(session), entryId)) return false;
    if (entryId === "stopTerrain")
      this.cases.stopTerrain.execute({ playerId, reason: "menu" });
    else this.cases[entryId].execute({ playerId });
    return true;
  }

  openStructurePicker() {
    return this.cases.listStructures.firstStep();
  }

  openStructurePack(pack: string, playerId: PlayerId) {
    const rows = this.cases.listStructures.rowsOf(pack);
    if (!rows.length)
      this.ui.feedback.showMessage(playerId, { message: "structureNotFound" });
    return rows;
  }

  chooseStructure(playerId: PlayerId, name: string, typed: boolean): boolean {
    if (
      this.cases.loadStructure.execute({ playerId, name, typed }) !== "loaded"
    )
      return false;
    this.ui.refresh(playerId);
    return true;
  }

  openPaste(playerId: PlayerId) {
    return pasteMenu(
      this.cases.confirmPaste.hasTarget(playerId, this.ui.currentTick()),
    );
  }

  openPlacer(playerId: PlayerId) {
    return placerMenu(
      this.cases.confirmPaste.hasTarget(playerId, this.ui.currentTick()),
    );
  }

  choosePlacer(playerId: PlayerId, entryId: string | undefined): MenuStep {
    return this.tryChoosePlacer(playerId, entryId) ?? "done";
  }

  tryChoosePlacer(
    playerId: PlayerId,
    entryId: string | undefined,
  ): MenuStep | undefined {
    const session = this.repo.get(playerId);
    if (session?.flow.kind !== "pasteAim" || !isBorrowed(session.clipboard))
      return undefined;
    if (entryId === undefined) return "done";
    if (!isOffered(this.openPlacer(playerId), entryId)) return undefined;
    switch (entryId) {
      case "placeHere":
        this.confirmPaste(playerId);
        return "done";
      case "rotate":
        if (this.cases.rotatePaste.execute({ playerId }) === "ignored")
          return "done";
        this.ui.refresh(playerId);
        return "placer";
      case "raise":
      case "lower":
        if (
          this.cases.liftPlacement.execute({
            playerId,
            delta: entryId === "raise" ? 1 : -1,
          }) === "ignored"
        )
          return "done";
        this.ui.refresh(playerId);
        return "placer";
      case "chooseStructure":
        return "structurePicker";
      case "endPaste":
        this.cases.endPasting.execute(playerId);
        return "done";
      case "cancel":
        return "done";
    }
  }

  choosePaste(playerId: PlayerId, entryId: string | undefined): boolean {
    const session = this.repo.get(playerId);
    if (
      session?.flow.kind !== "pasteAim" ||
      isBorrowed(session.clipboard) ||
      !isOffered(this.openPaste(playerId), entryId)
    )
      return false;
    switch (entryId) {
      case "pasteHere":
        this.confirmPaste(playerId);
        break;
      case "cancel":
        break;
      case "endPaste":
        this.cases.endPasting.execute(playerId);
        break;
      case "newCopy":
        session.startNewCopy();
        break;
      default: {
        const exhaustive: never = entryId;
        return exhaustive;
      }
    }
    return true;
  }

  private confirmPaste(playerId: PlayerId): void {
    if (
      this.cases.confirmPaste.confirm({
        playerId,
        tick: this.ui.currentTick(),
      }) === "pasted"
    )
      this.ui.refreshAfterPaste(playerId);
  }

  private dispatchEditEntry(id: EditEntryId, playerId: PlayerId) {
    switch (id) {
      case "fillBelow":
      case "removeAbove":
        this.cases.chooseTerrain.execute({ playerId, op: id });
        break;
      case "cut":
      case "copy":
        this.cases.chooseBoxStep.execute({ playerId, kind: id });
        break;

      default: {
        const exhaustive: never = id;
        return exhaustive;
      }
    }
  }

  private dispatchBuildEntry(id: BuildEntryId, playerId: PlayerId) {
    switch (id) {
      case "fill":
      case "frame":
      case "faces":
      case "walls":
        this.cases.confirmShape.execute({ playerId, style: id });
        break;
      case "gable":
      case "hip":
      case "cylinder":
      case "sphere":
      case "cube":
        this.cases.chooseHeighted.execute({ playerId, kind: id });
        break;
      case "sideCylinder":
        this.cases.chooseSideCylinder.execute({ playerId });
        break;

      default: {
        const exhaustive: never = id;
        return exhaustive;
      }
    }
  }
}
