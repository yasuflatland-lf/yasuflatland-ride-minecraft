import {
  type Player,
  ScriptEventSource,
  system,
  world,
} from "@minecraft/server";
import type { EndBuildSession } from "../../../application/build/endBuildSession";
import type { LiftPlacement } from "../../../application/build/liftPlacement";
import type { LoadStructure } from "../../../application/build/loadStructure";
import type { MenuChoices } from "../../../application/build/menuChoices";
import type { StandReader } from "../../../application/build/ports/stand";
import type { BuildStructureStore } from "../../../application/build/ports/structures";
import type { PressUndo } from "../../../application/build/pressUndo";
import type { ShowPreview } from "../../../application/build/showPreview";
import type { UndoEdit } from "../../../application/build/undoEdit";
import { AIR } from "../../../domain/build/blockState";
import { cellBox } from "../../../domain/build/box";
import {
  clipboardOf,
  frontOf,
  liftOf,
} from "../../../domain/build/clipboard/clipboard";
import { frontPlacement } from "../../../domain/build/clipboard/placement";
import { selectionOf } from "../../../domain/build/selection";
import type { BuildSessionRepository } from "../../../domain/build/sessionRepository";
import { cellOf } from "../../../domain/shared/cells";
import {
  asDimensionId,
  asPlayerId,
  type PlayerId,
} from "../../../domain/shared/ids";
import { blockHeightRange } from "../bedrock/bedrockBlockWorld";
import type { BedrockGhosts } from "../bedrock/bedrockGhosts";
import { BUILD_NAMESPACE } from "../identifiers";
import type { DescribeBuild } from "./describeBuild";
import { TEST_EDIT_EVENT, TEST_RESULT_EVENT } from "./identifiers";
import { layerRay } from "./layerRay";
import { parseFacing } from "./parse";
import type { recordMessages } from "./recordMessages";
import type { TestAimReader } from "./testAim";

export function registerTestEdit(
  choices: MenuChoices,
  undo: UndoEdit,
  pressUndo: PressUndo,
  describe: DescribeBuild,
  messages: Pick<
    ReturnType<typeof recordMessages>,
    "last" | "lastMode" | "hints" | "forget"
  >,
  repo: BuildSessionRepository,
  endSession: EndBuildSession,
  structures: BuildStructureStore,
  loadStructure: LoadStructure,
  liftPlacement: LiftPlacement,
  stand: StandReader,
  ghosts: Pick<BedrockGhosts, "loadedCount">,
  previewAim?: { aim: TestAimReader; preview: ShowPreview },
): void {
  const chooseFromMenu = new Map([
    [
      "shape",
      (id: PlayerId, entry: string, tick: number) =>
        choices.tryChooseShape(id, entry, tick) !== undefined,
    ],
    ["contents", choices.chooseContents.bind(choices)],
    ["stairContents", choices.chooseStairContents.bind(choices)],
    ["terrace", choices.chooseTerrace.bind(choices)],
    ["terrain", choices.chooseTerrain.bind(choices)],
    ["utility", choices.chooseUtility.bind(choices)],
    [
      "structure",
      (id: PlayerId, name: string) => choices.chooseStructure(id, name, false),
    ],
    [
      "placer",
      (id: PlayerId, entry: string) =>
        choices.tryChoosePlacer(id, entry) !== undefined,
    ],
    ["paste", choices.choosePaste.bind(choices)],
  ]);
  system.afterEvents.scriptEventReceive.subscribe(
    (ev) => {
      if (
        ev.sourceType !== ScriptEventSource.Server ||
        ev.id !== TEST_EDIT_EVENT
      )
        return;
      const [id, command, ...args] = ev.message.trim().split(/\s+/);
      const [menu, entry] = args;
      const choose = command === "menu" && menu && chooseFromMenu.get(menu);
      const player = world.getAllPlayers().find((p) => p.id === id);
      if (!player?.isValid) return;
      const playerId = asPlayerId(player.id);
      let offered: boolean | undefined;
      if (command !== "state") messages.forget(playerId);
      try {
        // A fresh session makes the first-edit check independent of scenario order.
        if (
          command === "reset" &&
          (args.length === 0 || (args.length === 1 && args[0] === "absent"))
        ) {
          if (describe.editStatus(playerId).isEditing) return;
          previewAim?.aim.setFacing(playerId, undefined);
          previewAim?.aim.setHit(playerId, undefined);
          endSession.execute(playerId);
          if (args.length === 0) repo.getOrCreate(playerId);
        } else if (command === "aim" && args.length === 1 && previewAim) {
          const facing =
            args[0] === "clear" ? undefined : parseFacing(args[0] ?? "");
          if (args[0] !== "clear" && !facing) return;
          previewAim.aim.setFacing(playerId, facing);
          previewAim.aim.setHit(playerId, undefined);
          previewAim.preview.refresh(playerId, system.currentTick);
        } else if (
          command === "aim" &&
          args.length === 3 &&
          args.every((value) => Number.isSafeInteger(Number(value))) &&
          previewAim
        ) {
          previewAim.aim.setFacing(playerId, undefined);
          previewAim.aim.setHit(
            playerId,
            cellOf({
              x: Number(args[0]),
              y: Number(args[1]),
              z: Number(args[2]),
            }),
          );
          previewAim.preview.refresh(playerId, system.currentTick);
        } else if (
          command === "snapshot" &&
          args.length === 6 &&
          args.every((value) => Number.isInteger(Number(value)))
        ) {
          const box = cellBox(
            cellOf({
              x: Number(args[0]),
              y: Number(args[1]),
              z: Number(args[2]),
            }),
            cellOf({
              x: Number(args[3]),
              y: Number(args[4]),
              z: Number(args[5]),
            }),
          );
          const dimensionId = asDimensionId(player.dimension.id);
          const handle = structures.capture(
            dimensionId,
            box,
            playerId,
            "exact",
          );
          if (handle === "tooLarge" || handle === "unreadable") {
            system.sendScriptEvent(
              TEST_RESULT_EVENT,
              JSON.stringify({
                player: player.name,
                error: `Snapshot capture refused: ${handle}`,
              }),
            );
            return;
          }
          repo.update(repo.getOrCreate(playerId), (session) =>
            session.recordSnapshot({ dimensionId, box, handle }),
          );
        } else if (
          command === "structure" &&
          args.length >= 6 &&
          args.length <= 9 &&
          args.slice(0, 6).every((v) => Number.isInteger(Number(v)))
        ) {
          const facing = parseFacing(args[6] ?? "east");
          const lift = Number(args[8] ?? 0);
          if (
            !facing ||
            (args[7] !== undefined && args[7] !== "front") ||
            !Number.isInteger(lift)
          ) {
            system.sendScriptEvent(
              TEST_RESULT_EVENT,
              JSON.stringify({
                player: player.name,
                error: "Invalid structure facing",
              }),
            );
            return;
          }
          const point1 = cellOf({
            x: Number(args[0]),
            y: Number(args[1]),
            z: Number(args[2]),
          });
          const box = cellBox(
            point1,
            cellOf({
              x: Number(args[3]),
              y: Number(args[4]),
              z: Number(args[5]),
            }),
          );
          const dimensionId = asDimensionId(player.dimension.id);
          const handle = structures.capture(dimensionId, box, playerId, "copy");
          if (handle === "tooLarge" || handle === "unreadable")
            throw new Error(handle);
          const selection = selectionOf(dimensionId, box, AIR);
          repo.update(repo.getOrCreate(playerId), (session) => {
            const clipboard = clipboardOf({
              selection,
              facing,
              handle,
              point1,
            });
            session.completeCopy(
              selection,
              args[7] === "front"
                ? { ...clipboard, placement: frontPlacement(lift) }
                : clipboard,
            );
            if (args[7] === "front") {
              const spot = stand.standOf(playerId);
              if (spot) session.standPaste(spot);
            }
          });
        } else if (
          command === "lift" &&
          args.length === 1 &&
          (args[0] === "1" || args[0] === "-1")
        ) {
          if (
            liftPlacement.execute({
              playerId,
              delta: args[0] === "1" ? 1 : -1,
            }) === "lifted"
          )
            previewAim?.preview.refresh(playerId, system.currentTick);
        } else if (command === "placer") {
          if (
            loadStructure.execute({
              playerId,
              name: args.join(" "),
              typed: false,
            }) === "loaded"
          )
            previewAim?.preview.refresh(playerId, system.currentTick);
        } else if (command === "releaseStructures" && args.length === 0) {
          repo.update(repo.getOrCreate(playerId), (session) => {
            session.endPasting();
            if (!session.isEditing) session.clearHistory();
          });
        } else if (command === "state" && args.length === 0) {
          const mode = messages.lastMode(playerId);
          const clipboard = repo.get(playerId)?.clipboard;
          system.sendScriptEvent(
            TEST_RESULT_EVENT,
            JSON.stringify({
              player: player.name,
              ...describe.execute(playerId),
              ghosts: ghosts.loadedCount(playerId),
              clipboard,
              ...(clipboard
                ? { front: frontOf(clipboard), lift: liftOf(clipboard) }
                : {}),
              pasteReadyDegrees:
                mode && "degrees" in mode ? mode.degrees : undefined,
              placeMode: mode && "name" in mode ? mode : undefined,
            }),
          );
          return;
        } else if (
          choose &&
          (args.length === 2 || (args.length === 1 && menu === "shape"))
        ) {
          offered = choose(playerId, entry ?? "", system.currentTick);
        } else if (
          command === "height" &&
          args.length === 1 &&
          Number.isInteger(Number(args[0]))
        ) {
          const current = repo.get(playerId);
          const flow = current?.flow;
          if (current && flow?.kind === "heightStep") {
            const range = blockHeightRange(player.dimension);
            repo.update(current, (session) =>
              session.aimHeight(layerRay(flow.base, Number(args[0])), range),
            );
          }
        } else if (
          command === "slot" &&
          args.length === 1 &&
          Number.isInteger(Number(args[0])) &&
          Number(args[0]) >= 0 &&
          Number(args[0]) < 9
        ) {
          player.selectedSlotIndex = Number(args[0]);
        } else if (command === "undo" && args.length === 0)
          undo.execute({ playerId });
        else if (command === "undoitem" && args.length === 0)
          pressUndo.execute({ playerId });
        else return;
      } catch {
        // A malformed test command must not interrupt the server event loop.
        return;
      }
      replyWhenSettled({
        player,
        playerId,
        describe,
        messages,
        offered,
        delayTicks: 0,
      });
    },
    { namespaces: [BUILD_NAMESPACE] },
  );
}

export function replyWhenSettled({
  player,
  playerId,
  describe,
  messages,
  offered,
  delayTicks,
}: {
  player: Player;
  playerId: PlayerId;
  describe: DescribeBuild;
  messages: Pick<
    ReturnType<typeof recordMessages>,
    "last" | "lastMode" | "hints"
  >;
  offered?: boolean;
  delayTicks: number;
}): void {
  const started = system.currentTick;
  const reply = () => {
    if (!player.isValid) return;
    const { flow, isEditing } = describe.editStatus(playerId);
    if (isEditing && system.currentTick - started < 200) {
      system.runTimeout(reply, 1);
      return;
    }
    const last = messages.last(playerId);
    const mode = messages.lastMode(playerId);
    system.sendScriptEvent(
      TEST_RESULT_EVENT,
      JSON.stringify({
        player: player.name,
        offered,
        flow,
        timedOut: isEditing,
        message: last?.message,
        count: last?.count,
        skippedCount: last?.skippedCount,
        undoHints: messages.hints(playerId),
        pasteReadyDegrees: mode && "degrees" in mode ? mode.degrees : undefined,
        ticks: system.currentTick - started,
      }),
    );
  };
  if (delayTicks === 0) reply();
  else system.runTimeout(reply, delayTicks);
}
