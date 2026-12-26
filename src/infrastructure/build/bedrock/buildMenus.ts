import { type Player, system } from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import type {
  MenuChoices,
  MenuStep,
} from "../../../application/build/menuChoices";
import { liftOf } from "../../../domain/build/clipboard/clipboard";
import {
  type BuildMenuEntryId,
  buildMenu,
  type ContentsEntryId,
  contentsMenu,
  type MenuEntry,
  type PasteEntryId,
  type PlacerEntryId,
  type RootEntryId,
  type TerrainEntryId,
  type UtilityEntryId,
} from "../../../domain/build/flow/menu";
import type { BuildFlow } from "../../../domain/build/flow/state";
import { isRoofKind } from "../../../domain/build/roof/roof";
import type { BuildSessionRepository } from "../../../domain/build/sessionRepository";
import { BUILD_SPEC } from "../../../domain/build/spec";
import type {
  StairContents,
  StairOp,
} from "../../../domain/build/stairs/contents";
import type { StructureInfo } from "../../../domain/build/structure/info";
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
  ) {}

  private async runMenu(player: Player, step: MenuStep): Promise<void> {
    while (player.isValid && step !== "done") {
      switch (step) {
        case "root":
        case "build":
          step = await this.shapeForm(player, step);
          break;
        case "placer":
          step = await this.placerForm(player);
          break;
        case "structurePicker":
          step = await this.structurePicker(player);
          break;
        case "contents":
          return this.contents(player);
        case "terrainConfirm":
          return this.terrainConfirm(player);
        default: {
          const exhaustive: never = step;
          return exhaustive;
        }
      }
    }
  }

  showStructurePicker(player: Player): Promise<void> {
    return this.exclusive(player, () =>
      this.runMenu(player, "structurePicker"),
    );
  }

  private async structurePicker(player: Player): Promise<MenuStep> {
    const playerId = asPlayerId(player.id);
    const { packs, direct, typed, dropped } =
      this.choices.openStructurePicker();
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
    if (!player.isValid || answer.status !== "answered") return "done";
    const choice = answer.choice;
    if (choice.startsWith("pack:"))
      return this.structurePackForm(player, choice.slice("pack:".length));
    if (choice === "type-name:") return this.typeStructureName(player);
    this.choices.chooseStructure(
      playerId,
      choice.slice("structure:".length),
      false,
    );
    return "done";
  }

  private async structurePackForm(
    player: Player,
    pack: string,
  ): Promise<MenuStep> {
    const playerId = asPlayerId(player.id);
    const rows = this.choices.openStructurePack(pack, playerId);
    if (!rows.length) return "structurePicker";
    const answer = await chooseFromFormResult<string>(
      player,
      BUILD_FORM.pickStructureTitle,
      [...rows.map(structureButton), { id: "back", textKey: BUILD_FORM.back }],
      { translate: BUILD_FORM.structurePackBody, with: [pack] },
    );
    if (!player.isValid || answer.status !== "answered") return "done";
    if (answer.choice === "back") return "structurePicker";
    this.choices.chooseStructure(
      playerId,
      answer.choice.slice("structure:".length),
      false,
    );
    return "done";
  }

  private async typeStructureName(player: Player): Promise<MenuStep> {
    const response = await new ModalFormData()
      .title({ translate: BUILD_FORM.typeName })
      .textField({ translate: BUILD_FORM.typeNameLabel }, "")
      .show(player);
    const value = response.formValues?.[0];
    if (!player.isValid || response.canceled || typeof value !== "string")
      return "done";
    const name = value.trim();
    if (name) this.choices.chooseStructure(asPlayerId(player.id), name, true);
    return "done";
  }

  showShapeMenu(player: Player): Promise<void> {
    return this.exclusive(player, () => this.runMenu(player, "root"));
  }

  private async shapeForm(
    player: Player,
    level: "root" | "build",
  ): Promise<MenuStep> {
    const playerId = asPlayerId(player.id);
    const flow = this.repo.get(playerId)?.flow;
    if (
      flow?.kind !== "selected" ||
      (level === "build" && flow.menuLevel !== level)
    )
      return "done";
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
    if (!player.isValid) return "done";
    const current = this.repo.get(playerId)?.flow;
    if (current !== opened) return "done";
    const choice =
      answer.status === "answered"
        ? answer.choice
        : level === "build"
          ? "back"
          : undefined;
    return this.choices.chooseShape(playerId, choice, system.currentTick);
  }

  showContentsMenu(player: Player): Promise<void> {
    return this.exclusive(player, () => this.runMenu(player, "contents"));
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
      await this.answerOrCancel(
        player,
        flow,
        () => {
          const form = this.choices.openStairMenu(flow);
          return chooseFromForm(
            player,
            form.op === "terrace"
              ? BUILD_FORM.terraceTitle
              : BUILD_FORM.stairContentsTitle,
            form.op === "terrace"
              ? form.entries.map((entry) => ({
                  id: entry.id,
                  textKey: menuLabel(entry),
                }))
              : form.entries.map(({ id }) => ({
                  id,
                  textKey: stairLabels[id],
                })),
            form.op === "terrace"
              ? {
                  translate: BUILD_FORM.terraceBody,
                  with: [String(form.count)],
                }
              : undefined,
          );
        },
        (id) => {
          if (op === "terrace") this.choices.chooseTerrace(playerId, id);
          else this.choices.chooseStairContents(playerId, id);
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
    return this.exclusive(player, async () => {
      const playerId = asPlayerId(player.id);
      const entries = this.choices.openUtility(playerId);
      if (entries === "root") return this.runMenu(player, entries);
      const id = await chooseFromForm(
        player,
        BUILD_FORM.utilityTitle,
        entries.map((entry) => ({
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
        return this.runMenu(player, "placer");
      const id = await chooseFromForm(
        player,
        BUILD_FORM.utilityTitle,
        this.choices.openPaste(playerId).map((entry) => ({
          id: entry.id,
          textKey: menuLabel(entry),
        })),
      );
      if (player.isValid) this.choices.choosePaste(playerId, id);
    });
  }

  private async placerForm(player: Player): Promise<MenuStep> {
    const playerId = asPlayerId(player.id);
    const session = this.repo.get(playerId);
    const clipboard = session?.clipboard;
    if (
      session?.flow.kind !== "pasteAim" ||
      clipboard?.contents.kind !== "borrowed"
    )
      return "done";
    const id = await chooseFromForm(
      player,
      BUILD_FORM.placerTitle,
      this.choices.openPlacer(playerId).map((entry) => ({
        id: entry.id,
        textKey: menuLabel(entry),
      })),
      { translate: BUILD_FORM.placerLift, with: [String(liftOf(clipboard))] },
    );
    if (!player.isValid) return "done";
    return this.choices.choosePlacer(playerId, id);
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
    const form = this.choices.openTerrainConfirm(playerId);
    if (!flow || !form) return;
    const { op, entries, sides, minY, maxY } = form;
    await this.answerOrCancel(
      player,
      flow,
      () =>
        chooseFromForm(
          player,
          op === "fillBelow"
            ? BUILD_FORM.fillBelowTitle
            : BUILD_FORM.removeAboveTitle,
          entries.map((entry) => ({
            id: entry.id,
            textKey: menuLabel(entry),
          })),
          {
            translate:
              op === "fillBelow"
                ? BUILD_FORM.fillBelowBody
                : BUILD_FORM.removeAboveBody,
            with: [
              String(sides.x),
              String(sides.z),
              String(minY),
              String(maxY),
            ],
          },
        ),
      (id) => this.choices.chooseTerrain(playerId, id),
    );
  }
}
