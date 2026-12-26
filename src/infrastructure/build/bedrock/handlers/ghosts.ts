import { system, world } from "@minecraft/server";
import type { BedrockGhosts } from "../bedrockGhosts";

export function registerGhosts(ghosts: BedrockGhosts): void {
  system.run(() => ghosts.sweep());
  system.runInterval(() => ghosts.step(), 1);
  world.afterEvents.entityLoad.subscribe(({ entity }) =>
    ghosts.removeIfOrphan(entity),
  );
}
