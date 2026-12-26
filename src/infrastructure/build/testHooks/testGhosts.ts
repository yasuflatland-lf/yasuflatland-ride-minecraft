import {
  type Player,
  ScriptEventSource,
  system,
  world,
} from "@minecraft/server";
import type { Ghosts } from "../../../application/build/ports/ghosts";
import type { GhostBlock } from "../../../domain/build/ghost/block";
import { GHOST_LOOKS } from "../../../domain/build/ghost/look";
import { GHOST_SHAPES } from "../../../domain/build/ghost/shape";
import {
  FACINGS,
  facingFromYaw,
  facingVector,
  rightOf,
} from "../../../domain/build/rotation/facing";
import { cellOf } from "../../../domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../../domain/shared/ids";
import { BUILD_NAMESPACE } from "../identifiers";
import { TEST_GHOSTS_EVENT } from "./identifiers";

function sample(player: Player): GhostBlock[] {
  const forward = facingVector(facingFromYaw(player.getRotation().y));
  const right = rightOf(forward);
  const origin = cellOf(player.location);
  function at(column: number, row: number) {
    return cellOf({
      x: origin.x + 3 * forward.x + column * right.x,
      y: origin.y + row,
      z: origin.z + 3 * forward.z + column * right.z,
    });
  }
  const blocks: GhostBlock[] = GHOST_LOOKS.map((look, i) => ({
    cell: at(Math.floor(i / 3) - 4, i % 3),
    look,
    shape: "cube",
    side: "south",
  }));
  for (const [row, shape] of GHOST_SHAPES.entries()) {
    for (const [column, side] of FACINGS.entries()) {
      blocks.push({
        cell: at(column * 2 - 3, row + 4),
        look: "common",
        shape,
        side,
      });
    }
  }
  return blocks;
}

export function registerTestGhosts(ghosts: Ghosts): void {
  system.afterEvents.scriptEventReceive.subscribe(
    (ev) => {
      if (
        ev.sourceType !== ScriptEventSource.Server ||
        ev.id !== TEST_GHOSTS_EVENT
      )
        return;
      const match = /^(.+) (show|hide)$/.exec(ev.message.trim());
      if (!match) return;
      const player = world.getAllPlayers().find((p) => p.name === match[1]);
      if (!player?.isValid) return;
      const id = asPlayerId(player.id);
      if (match[2] === "hide") ghosts.hide(id);
      else
        ghosts.show(id, {
          dimensionId: asDimensionId(player.dimension.id),
          blocks: sample(player),
        });
    },
    { namespaces: [BUILD_NAMESPACE] },
  );
}
