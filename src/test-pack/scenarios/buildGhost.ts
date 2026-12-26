import { system } from "@minecraft/server";
import { GHOST_LOOKS } from "../../domain/build/ghost/look";
import { GHOST_SHAPES } from "../../domain/build/ghost/shape";
import { FACINGS } from "../../domain/build/rotation/facing";
import {
  buildId,
  GHOST_BLOCK_TYPE,
} from "../../infrastructure/build/identifiers";
import { TEST_GHOSTS_EVENT } from "../../infrastructure/build/testHooks/identifiers";
import { type Arena, wait } from "../arena";
import type { Outcome } from "../outcome";
import { check, withBuilder } from "./buildFlow";

export async function buildGhostEntity(a: Arena): Promise<Outcome> {
  const ghost = a.dim.spawnEntity(GHOST_BLOCK_TYPE, a.at(20.5, a.gy + 2, 20.5));
  try {
    ghost.setProperty(buildId("look"), 25);
    ghost.setProperty(buildId("shape"), 4);
    // Bedrock applies property changes on the next tick.
    await wait(1);
    const look = ghost.getProperty(buildId("look"));
    const shape = ghost.getProperty(buildId("shape"));
    return {
      pass: look === 25 && shape === 4,
      detail: `look=${look} shape=${shape}`,
    };
  } finally {
    if (ghost.isValid) ghost.remove();
  }
}

export function buildGhostSample(a: Arena): Promise<Outcome> {
  return withBuilder(a, async ({ player, hold, edit }) => {
    // A session redraw would hide the sample because it has no paste target.
    hold(false);
    await edit("reset absent");
    const count = () =>
      a.dim.getEntities({
        type: GHOST_BLOCK_TYPE,
        location: player.location,
        maxDistance: 16,
      }).length;
    const expected = GHOST_LOOKS.length + GHOST_SHAPES.length * FACINGS.length;
    try {
      system.sendScriptEvent(TEST_GHOSTS_EVENT, `${player.name} show`);
      await wait(4);
      const shown = count();
      check(shown === expected, `expected ${expected} ghosts, saw ${shown}`);
    } finally {
      system.sendScriptEvent(TEST_GHOSTS_EVENT, `${player.name} hide`);
      await wait(3);
    }
    check(count() === 0, "ghosts remained after hide");
  });
}
