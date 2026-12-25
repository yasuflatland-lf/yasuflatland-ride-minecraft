import { system, world } from "@minecraft/server";
import type { PressGaps } from "../../../../application/build/pressGaps";
import { blockTapOf } from "../../../../domain/build/blockTap";
import { isBorrowed } from "../../../../domain/build/clipboard/clipboard";
import {
  acceptsAnyItemUse,
  isAimRole,
  routePress,
} from "../../../../domain/build/flow/press";
import { cellOf } from "../../../../domain/shared/cells";
import type { Debounces } from "../../../../domain/shared/debounce";
import {
  asDimensionId,
  asPlayerId,
  type PlayerId,
} from "../../../../domain/shared/ids";
import { blockFaceOf } from "../../../shared/engine/faces";
import { buildItemRole } from "../../identifiers";
import { heldBuildItem } from "../heldBuildItem";
import {
  type BlockPressContext,
  blockPressIntent,
  pressBlockCell,
  showFollowUp,
} from "./wandPress";

export function registerWand(
  context: BlockPressContext & {
    debounce: Debounces<PlayerId>;
    pasteDebounce: Debounces<PlayerId>;
    pressGaps: PressGaps;
  },
): void {
  const { aim, debounce, menus, pasteDebounce, pressGaps, pressWand, repo } =
    context;
  world.beforeEvents.playerBreakBlock.subscribe((ev) => {
    const role = heldBuildItem(ev.player);
    if (!isAimRole(role)) return;
    if (
      role === "placer" &&
      repo.get(asPlayerId(ev.player.id))?.flow.kind !== "pasteAim"
    )
      return;
    ev.cancel = true;
  });
  world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
    const role = heldBuildItem(ev.player);
    if (!isAimRole(role)) return;
    ev.cancel = true;
    const player = ev.player;
    const playerId = asPlayerId(player.id);
    const tick = system.currentTick;
    const quietTicks = pressGaps.note(playerId, tick);
    if (!ev.isFirstEvent) return;
    const session = repo.get(playerId);
    const flow = session?.flow ?? { kind: "idle" };
    const intent = blockPressIntent(session, role, player.isSneaking);
    if (intent === "ignore") return;
    // A PC right-click can emit itemUse before the deferred block action runs.
    if (intent === "tapPaste" || intent === "pickStructure") {
      debounce.record(playerId, tick);
      pasteDebounce.record(playerId, tick);
    }
    if (
      (intent === "confirmLiveHeight" || intent === "openUtilityMenu") &&
      acceptsAnyItemUse(flow) &&
      !debounce.press(playerId, system.currentTick)
    )
      return;
    const command = {
      player,
      playerId,
      role,
      tap: blockTapOf(
        asDimensionId(ev.block.dimension.id),
        cellOf(ev.block.location),
        blockFaceOf(ev.blockFace),
      ),
    };
    system.run(() => {
      pressBlockCell(context, { ...command, quietTicks, tick }, intent);
    });
  });
  world.afterEvents.itemUse.subscribe(({ source, itemStack }) => {
    if (!source.isValid) return;
    const role = buildItemRole(itemStack.typeId);
    if (!isAimRole(role)) return;
    const playerId = asPlayerId(source.id);
    // Opening the menu must not swallow the next commit; commits also debounce across anchors.
    const session = repo.get(playerId);
    const flow = session?.flow ?? { kind: "idle" };
    const tick = system.currentTick;
    const quietTicks = pressGaps.note(playerId, tick);
    const presses =
      source.isSneaking && flow.kind === "pasteAim" ? pasteDebounce : debounce;
    // Stair confirmation uses the gap across both event routes, including held repeats.
    if (
      !presses.press(playerId, tick) &&
      !(role === "wand" && flow.kind === "stairAim")
    )
      return;
    if (!session && role === "wand") return;
    const target =
      role === "placer" ||
      flow.kind === "stairAim" ||
      flow.kind === "stairContents" ||
      flow.kind === "pasteAim"
        ? undefined
        : aim.aim(playerId);
    const intent = routePress({
      flow,
      role,
      borrowed: isBorrowed(session?.clipboard),
      route: "itemUse",
      target: target ? (target.block ? "block" : "air") : "none",
      sneaking: source.isSneaking,
    }).kind;
    const followUp = pressWand.execute({
      playerId,
      intent,
      quietTicks,
      dimensionId: asDimensionId(source.dimension.id),
      itemUse: { aim: target, tick, sneaking: source.isSneaking },
    });
    showFollowUp(menus, source, followUp);
  });
}
