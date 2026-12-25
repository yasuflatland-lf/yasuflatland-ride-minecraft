import { type Player, system } from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import type { ListStructures } from "../../../application/build/listStructures";
import type { MenuChoices } from "../../../application/build/menuChoices";
import type { BuildBlockWorld } from "../../../application/build/ports/blocks";
import type { BuildFeedback } from "../../../application/build/ports/feedback";
import { liftOf } from "../../../domain/build/clipboard/clipboard";
import {
  type BuildMenuEntryId,
  buildMenu,
  type ContentsEntryId,
  contentsMenu,
  type MenuEntry,
  type PasteEntryId,
  type PlacerEntryId,
  pasteMenu,
  placerMenu,
  type RootEntryId,
  stairContentsMenu,
  type TerrainEntryId,
  terraceMenu,
  terrainMenu,
  type UtilityEntryId,
  utilityMenu,
} from "../../../domain/build/flow/menu";
import type { BuildFlow } from "../../../domain/build/flow/state";
import { isRoofKind } from "../../../domain/build/roof/roof";
import type { BuildSessionRepository } from "../../../domain/build/sessionRepository";
import { BUILD_SPEC } from "../../../domain/build/spec";
import {
  type StairContents,
  type StairOp,
  TERRACE_ROLES,
} from "../../../domain/build/stairs/contents";
import { stairCellCount } from "../../../domain/build/stairs/roles";
import type { StructureInfo } from "../../../domain/build/structure/info";
import {
  fillBelowBox,
  removeAboveBox,
  terrainAreaOf,
  terrainSides,
} from "../../../domain/build/terrain/area";
import { asPlayerId } from "../../../domain/shared/ids";
import {
  chooseFromForm,
  chooseFromFormResult,
} from "../../shared/forms/choiceForm";
import { createExclusiveGuard } from "../../shared/forms/exclusiveForm";
import { BUILD_FORM } from "../identifiers";

function structureButton({ name, size }: StructureInfo) {
  return {
    id: `structure:${name}`,
    label: { text: `${name}  ${size.x}x${size.y}x${size.z}` },
  };
}

function menuLabel(
  entry: MenuEntry<
    | RootEntryId
    | BuildMenuEntryId
    | ContentsEntryId
    | TerrainEntryId
    | UtilityEntryId
    | PasteEntryId
    | PlacerEntryId
  >,
): string {
  return BUILD_FORM[entry.id];
}

const stairLabels = {
  passage: BUILD_FORM.stairPassage,
  fillBelow: BUILD_FORM.stairFillBelow,
  stepsOnly: BUILD_FORM.stepsOnly,
  cancel: BUILD_FORM.cancel,
} satisfies Record<StairContents | "cancel", string>;

export interface BuildMenus {
  showStructurePicker(player: Player): Promise<void>;
  showContentsMenu(player: Player): Promise<void>;
  showStairContentsMenu(player: Player): Promise<void>;
  showTerraceMenu(player: Player): Promise<void>;
  showUtilityMenu(player: Player): Promise<void>;
  showPasteMenu(player: Player): Promise<void>;
}

export class BedrockBuildMenus implements BuildMenus {
  private readonly exclusive = createExclusiveGuard("Build menu");

  constructor(
    private readonly repo: BuildSessionRepository,
    private readonly choices: MenuChoices,
    private readonly world: Pick<BuildBlockWorld, "heightRange">,
    private readonly listStructures: Pick<
      ListStructures,
      "firstStep" | "rowsOf"
    >,
    private readonly feedback: Pick<BuildFeedback, "showMessage">,
  ) {}

  showStructurePicker(player: Player): Promise<void> {
    return this.exclusive(player, () => this.structurePicker(player));
  }

  private async structurePicker(player: Player): Promise<void> {
    const playerId = asPlayerId(player.id);
    while (true) {
      const { packs, direct, typed, dropped } = this.listStructures.firstStep();
      const answer = await chooseFromFormResult<string>(
        player,
        BUILD_FORM.pickStructureTitle,
        [
          ...packs.map((pack) => ({
            id: `pack:${pack}`,
            label: { translate: BUILD_FORM.structurePack, with: [pack] },
          })),
          ...direct.map(structureButton),
          ...typed.map(structureButton),
          { id: "type-name:", textKey: BUILD_FORM.typeName },
        ],
        dropped
          ? {
              translate: BUILD_FORM.packsDropped,
              with: [String(BUILD_SPEC.placerAnnouncedMemoryLimit)],
            }
          : undefined,
      );
      if (!player.isValid || answer.status !== "answered") return;
      let choice = answer.choice;
      if (choice.startsWith("pack:")) {
        const pack = choice.slice("pack:".length);
        const rows = this.listStructures.rowsOf(pack);
        if (!rows.length) {
          this.feedback.showMessage(playerId, { message: "structureNotFound" });
          continue;
        }
        const selection = await chooseFromFormResult<string>(
          player,
          BUILD_FORM.pickStructureTitle,
          [
            ...rows.map(structureButton),
            { id: "back", textKey: BUILD_FORM.back },
          ],
          { translate: BUILD_FORM.structurePackBody, with: [pack] },
        );
        if (!player.isValid || selection.status !== "answered") return;
        if (selection.choice === "back") continue;
        choice = selection.choice;
      }
      if (choice === "type-name:") {
        const response = await new ModalFormData()
          .title({ translate: BUILD_FORM.typeName })
          .textField({ translate: BUILD_FORM.typeNameLabel }, "")
          .show(player);
        const value = response.formValues?.[0];
        if (!player.isValid || response.canceled || typeof value !== "string")
          return;
        const name = value.trim();
        if (name) this.choices.chooseStructure(playerId, name, true);
      } else {
        this.choices.chooseStructure(
          playerId,
          choice.slice("structure:".length),
          false,
        );
      }
      return;
    }
  }

  showShapeMenu(player: Player): Promise<void> {
    return this.exclusive(player, () => this.shapeMenus(player, "root"));
  }

  private async shapeMenus(
    player: Player,
    level: "root" | "build",
  ): Promise<void> {
    const playerId = asPlayerId(player.id);
    while (true) {
      const flow = this.repo.get(playerId)?.flow;
      if (
        flow?.kind !== "selected" ||
        (level === "build" && flow.menuLevel !== level)
      )
        return;
      const entries =
        level === "root"
          ? this.choices.openShapeMenu(playerId, system.currentTick)
          : buildMenu(flow);
      const opened = this.repo.get(playerId)?.flow;
      const answer = await chooseFromFormResult(
        player,
        level === "root" ? BUILD_FORM.shapeTitle : BUILD_FORM.buildShapeTitle,
        entries.map((entry) => ({
          id: entry.id,
          textKey: menuLabel(entry),
        })),
      );
      if (!player.isValid) return;
      const current = this.repo.get(playerId)?.flow;
      if (current !== opened) return;
      const choice =
        answer.status === "answered"
          ? answer.choice
          : level === "build"
            ? "back"
            : undefined;
      if (!this.choices.chooseShape(playerId, choice, system.currentTick))
        return;
      if (choice === "buildShape" || choice === "back") {
        level = choice === "buildShape" ? "build" : "root";
        continue;
      }
      const next = this.repo.get(playerId)?.flow;
      if (next?.kind === "terrainConfirm") await this.terrainConfirm(player);
      if (next?.kind === "heightStep" && next.heightLocked)
        await this.contents(player);
      return;
    }
  }

  showContentsMenu(player: Player): Promise<void> {
    return this.exclusive(player, () => this.contents(player));
  }

  showStairContentsMenu(player: Player): Promise<void> {
    return this.stairForm(player, "stairs");
  }

  showTerraceMenu(player: Player): Promise<void> {
    return this.stairForm(player, "terrace");
  }

  private stairForm(player: Player, op: StairOp): Promise<void> {
    return this.exclusive(player, async () => {
      const playerId = asPlayerId(player.id);
      const flow = this.repo.get(playerId)?.flow;
      if (flow?.kind !== "stairContents" || flow.op !== op) return;
      const terrace = op === "terrace";
      await this.answerOrCancel(
        player,
        flow,
        () =>
          chooseFromForm(
            player,
            terrace ? BUILD_FORM.terraceTitle : BUILD_FORM.stairContentsTitle,
            terrace
              ? terraceMenu(flow).map((entry) => ({
                  id: entry.id,
                  textKey: menuLabel(entry),
                }))
              : stairContentsMenu(flow).map(({ id }) => ({
                  id,
                  textKey: stairLabels[id],
                })),
            terrace
              ? {
                  translate: BUILD_FORM.terraceBody,
                  with: [
                    String(
                      stairCellCount(
                        flow.staircase,
                        TERRACE_ROLES,
                        this.world.heightRange(flow.start.dimensionId),
                      ),
                    ),
                  ],
                }
              : undefined,
          ),
        (id) => {
          const choose = terrace ? "chooseTerrace" : "chooseStairContents";
          this.choices[choose](playerId, id);
          // A refused edit leaves the fixed goal in place, but the form has closed.
          if (this.repo.get(playerId)?.flow === flow)
            this.choices[choose](playerId, "cancel");
        },
      );
    });
  }

  private async answerOrCancel<Id extends string>(
    player: Player,
    flow: BuildFlow,
    ask: () => Promise<Id | "cancel" | undefined>,
    apply: (id: Id | "cancel") => void,
  ): Promise<void> {
    const playerId = asPlayerId(player.id);
    let id: Id | "cancel" | undefined;
    try {
      id = await ask();
    } finally {
      if (player.isValid && this.repo.get(playerId)?.flow === flow)
        apply(id ?? "cancel");
    }
  }

  showUtilityMenu(player: Player): Promise<void> {
    if (this.repo.get(asPlayerId(player.id))?.flow.kind === "selected")
      return this.showShapeMenu(player);
    return this.exclusive(player, async () => {
      const playerId = asPlayerId(player.id);
      const session = this.repo.get(playerId);
      if (!session) return;
      const id = await chooseFromForm(
        player,
        BUILD_FORM.utilityTitle,
        utilityMenu(session).map((entry) => ({
          id: entry.id,
          textKey: menuLabel(entry),
        })),
      );
      if (!player.isValid) return;
      this.choices.chooseUtility(playerId, id);
    });
  }

  showPasteMenu(player: Player): Promise<void> {
    return this.exclusive(player, async () => {
      const playerId = asPlayerId(player.id);
      const session = this.repo.get(playerId);
      if (session?.flow.kind !== "pasteAim") return;
      if (session.clipboard?.contents.kind === "borrowed")
        return this.placerMenu(player);
      const id = await chooseFromForm(
        player,
        BUILD_FORM.utilityTitle,
        pasteMenu().map((entry) => ({
          id: entry.id,
          textKey: menuLabel(entry),
        })),
      );
      if (player.isValid) this.choices.choosePaste(playerId, id);
    });
  }

  private async placerMenu(player: Player): Promise<void> {
    const playerId = asPlayerId(player.id);
    while (player.isValid) {
      const session = this.repo.get(playerId);
      const clipboard = session?.clipboard;
      if (
        session?.flow.kind !== "pasteAim" ||
        clipboard?.contents.kind !== "borrowed"
      )
        return;
      const id = await chooseFromForm(
        player,
        BUILD_FORM.placerTitle,
        placerMenu().map((entry) => ({
          id: entry.id,
          textKey: menuLabel(entry),
        })),
        { translate: BUILD_FORM.placerLift, with: [String(liftOf(clipboard))] },
      );
      if (!player.isValid) return;
      const next = this.choices.choosePlacer(playerId, id);
      if (next === "pickStructure") return this.structurePicker(player);
      if (next !== "reopen") return;
    }
  }

  private async contents(player: Player): Promise<void> {
    const playerId = asPlayerId(player.id);
    const session = this.repo.get(playerId);
    if (session?.flow.kind !== "heightStep") return;
    const id = await chooseFromForm(
      player,
      isRoofKind(session.flow.heightedKind)
        ? BUILD_FORM.roofTitle
        : BUILD_FORM.solidTitle,
      contentsMenu(session.flow).map((entry) => ({
        id: entry.id,
        textKey: menuLabel(entry),
      })),
    );
    if (!player.isValid) return;
    this.choices.chooseContents(playerId, id);
  }

  private async terrainConfirm(player: Player): Promise<void> {
    const playerId = asPlayerId(player.id);
    const flow = this.repo.get(playerId)?.flow;
    if (flow?.kind !== "terrainConfirm") return;
    const area = terrainAreaOf(
      flow.selection.box,
      flow.taps.from,
      flow.taps.to,
    );
    const range = this.world.heightRange(flow.selection.dimensionId);
    const box =
      flow.op === "fillBelow"
        ? fillBelowBox(area, range)
        : removeAboveBox(area, range);
    if (!box) {
      this.choices.chooseTerrain(playerId, "confirm");
      return;
    }
    const sides = terrainSides(area);
    await this.answerOrCancel(
      player,
      flow,
      () =>
        chooseFromForm(
          player,
          flow.op === "fillBelow"
            ? BUILD_FORM.fillBelowTitle
            : BUILD_FORM.removeAboveTitle,
          terrainMenu(flow).map((entry) => ({
            id: entry.id,
            textKey: menuLabel(entry),
          })),
          {
            translate:
              flow.op === "fillBelow"
                ? BUILD_FORM.fillBelowBody
                : BUILD_FORM.removeAboveBody,
            with: [
              String(sides.x),
              String(sides.z),
              String(box.min.y),
              String(box.max.y),
            ],
          },
        ),
      (id) => this.choices.chooseTerrain(playerId, id),
    );
  }
}
