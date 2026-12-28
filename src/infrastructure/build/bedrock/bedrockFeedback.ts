import {
  MolangVariableMap,
  type Player,
  type RawMessage,
  type RGB,
} from "@minecraft/server";
import type {
  BuildFeedback,
  BuildMessage,
  BuildNotice,
} from "../../../application/build/ports/feedback";
import type { MarkerEdge } from "../../../domain/build/cornerMarker";
import type { PreviewSet } from "../../../domain/build/preview/preview";
import { BUILD_SPEC } from "../../../domain/build/spec";
import type { DimensionId, PlayerId } from "../../../domain/shared/ids";
import type { Vec3 } from "../../../domain/shared/vec";
import { playerById } from "../../shared/engine/players";
import { BUILD_MESSAGE } from "../identifiers";
import {
  MARKER_COLORS,
  MARKER_DIRECTIONS,
  MARKER_PARTICLE,
  OUTLINE_COLOR,
  OUTLINE_PARTICLE,
} from "./markerStyle";

const PREVIEW_LAYERS = [
  "startMarker",
  "tapMarker",
  "shape",
  "endMarker",
  "sharedMarker",
  "roof",
  "stairs",
  "paste",
  "pasteVertical",
  "pasteFront",
] as const satisfies readonly (keyof PreviewSet)[];

const OUTLINE_STYLES = {
  shape: OUTLINE_COLOR,
  roof: OUTLINE_COLOR,
  stairs: OUTLINE_COLOR,
  paste: "minecraft:blue_flame_particle",
  pasteVertical: "minecraft:basic_flame_particle",
  pasteFront: { red: 1, green: 0.9, blue: 0.1 },
};

function messageArgs(message: BuildMessage): string[] | RawMessage {
  switch (message.message) {
    case "building":
      return {
        rawtext: [
          {
            translate: `tile.${message.material.typeId.replace(/^.*:/, "")}.name`,
          },
        ],
      };
    case "terrainProgress":
      return [String(message.count), String(message.pendingChunks)];
    case "undoDonePartial":
      return [String(message.count), String(message.skippedCount)];
    case "tooLarge":
      return [
        String(message.count),
        String(BUILD_SPEC.maxVolume),
        String(BUILD_SPEC.maxCopyVolume),
      ];
    case "endSet":
    case "copied":
    case "editDone":
    case "editDoneCount":
    case "undoDone":
    case "rotateTooLarge":
    case "rotateDone":
      return [String(message.count)];
    case "pasteInactive":
    case "structureReading":
    case "structureNotFound":
    case "pasteTapPosition":
    case "placeTapPosition":
    case "cutRestored":
    case "cutIncomplete":
    case "removing":
    case "pointSet":
    case "heightAim":
    case "stairTapGoal":
    case "noStairGoal":
    case "materialRefused":
    case "fillMaterialRefused":
    case "endCleared":
    case "startCleared":
    case "selectionCleared":
    case "noSelection":
    case "roofAboveWorld":
    case "busy":
    case "busyTerrain":
    case "noClipboard":
    case "noGround":
    case "spawnGlassRefused":
    case "nothingToUndo":
    case "pasteFailed":
    case "pasteIncomplete":
    case "pasteBlocked":
    case "rotateBlocked":
    case "rotateFailed":
    case "rotateIncomplete":
    case "copyUnreadable":
    case "undoFailed":
      return [];
  }
}

function viewerIn(
  playerId: PlayerId,
  dimensionId: DimensionId | undefined,
): Player | undefined {
  const player = playerById(playerId);
  if (
    !player?.isValid ||
    (dimensionId !== undefined && player.dimension.id !== dimensionId)
  )
    return undefined;
  return player;
}

interface FeedbackListener {
  onMessage?: BuildFeedback["showMessage"];
  onMode?: BuildFeedback["showMode"];
  onUndoHint?: BuildFeedback["showUndoHint"];
}

export class BedrockFeedback implements BuildFeedback {
  readonly listeners = new Set<FeedbackListener>();

  showNotice(playerId: PlayerId, notice: BuildNotice): void {
    const player = playerById(playerId);
    if (!player?.isValid) return;
    player.sendMessage({
      translate: BUILD_MESSAGE[notice.notice],
      with: [
        String(
          notice.notice === "terrainWaiting" ? notice.chunks : notice.count,
        ),
      ],
    });
  }

  showUndoHint(...args: Parameters<BuildFeedback["showUndoHint"]>): void {
    for (const listener of this.listeners) listener.onUndoHint?.(...args);
    const [playerId] = args;
    const player = playerById(playerId);
    if (!player?.isValid) return;
    player.sendMessage({ translate: BUILD_MESSAGE.undoHint });
  }

  showMessage(playerId: PlayerId, message: BuildMessage): void {
    for (const listener of this.listeners)
      listener.onMessage?.(playerId, message);
    const player = playerById(playerId);
    if (!player?.isValid) return;
    player.onScreenDisplay.setActionBar({
      translate: BUILD_MESSAGE[message.message],
      with: messageArgs(message),
    });
  }

  showSize(
    playerId: PlayerId,
    size: { x: number; y: number; z: number },
    aiming = false,
  ): void {
    const player = playerById(playerId);
    if (!player?.isValid) return;
    player.onScreenDisplay.setActionBar({
      translate: aiming
        ? BUILD_MESSAGE.heightAimSize
        : BUILD_MESSAGE.heightSize,
      with: [String(size.x), String(size.y), String(size.z)],
    });
  }

  showMode(...args: Parameters<BuildFeedback["showMode"]>): void {
    for (const listener of this.listeners) listener.onMode?.(...args);
    const [playerId, mode] = args;
    const player = playerById(playerId);
    if (!player?.isValid) return;
    const size = [
      String(mode.size.x),
      String(mode.size.y),
      String(mode.size.z),
    ];
    const line = {
      translate: BUILD_MESSAGE[mode.kind],
      with:
        "name" in mode
          ? [mode.name, ...size]
          : [...size, String(mode.blockCount), String(mode.degrees)],
    };
    player.onScreenDisplay.setActionBar(
      player.isSneaking
        ? {
            // The separator stays in script because lang values lose trailing spaces.
            rawtext: [
              { translate: BUILD_MESSAGE.sneakingPrefix },
              { text: " " },
              line,
            ],
          }
        : line,
    );
  }

  drawPreview(
    playerId: PlayerId,
    dimensionId: DimensionId | undefined,
    set: PreviewSet,
  ): void {
    const player = viewerIn(playerId, dimensionId);
    if (!player) return;
    for (const layer of PREVIEW_LAYERS) {
      if (
        layer === "startMarker" ||
        layer === "tapMarker" ||
        layer === "endMarker" ||
        layer === "sharedMarker"
      ) {
        if (!this.spawnMarker(player, set[layer], MARKER_COLORS[layer])) return;
        continue;
      }
      const points = set[layer];
      if (points.length === 0) continue;
      const style = OUTLINE_STYLES[layer];
      if (typeof style === "string") {
        if (!this.spawnAll(player, style, points)) return;
      } else {
        const molang = new MolangVariableMap();
        molang.setColorRGB("variable.color", style);
        if (!this.spawnAll(player, OUTLINE_PARTICLE, points, molang)) return;
      }
    }
  }

  private spawnMarker(
    player: Player,
    edges: readonly MarkerEdge[],
    color: RGB,
  ): boolean {
    for (const edge of edges) {
      if (!player.isValid) return false;
      const molang = new MolangVariableMap();
      molang.setColorRGB("variable.color", color);
      molang.setVector3("variable.direction", MARKER_DIRECTIONS[edge.axis]);
      molang.setFloat("variable.length", edge.length);
      try {
        player.spawnParticle(MARKER_PARTICLE, edge.center, molang);
      } catch {
        // Spawning into an unloaded chunk can throw.
        return false;
      }
    }
    return true;
  }

  private spawnAll(
    player: Player,
    particle: string,
    points: readonly Vec3[],
    molang?: MolangVariableMap,
  ): boolean {
    for (const point of points) {
      if (!player.isValid) return false;
      try {
        player.spawnParticle(particle, point, molang);
      } catch {
        // The engine can throw for a point in an unloaded chunk. Skip this
        // player's outline for the tick so the other players still get theirs.
        return false;
      }
    }
    return true;
  }
}
