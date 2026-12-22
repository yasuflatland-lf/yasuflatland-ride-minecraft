import { LIMITS } from "./limits";
import type { StructureId } from "./packLayout";

export const ANNOUNCE = {
  structuresEventId: "yasu_build:structures",
  listRequestEventId: "yasu_build:list_structures",
  version: 1,
} as const;

export function announceMessages(ids: readonly StructureId[]): string[] {
  const messages: string[] = [];
  let chunk: StructureId[] = [];
  for (const id of ids) {
    const candidate = [...chunk, id];
    if (
      JSON.stringify({ v: ANNOUNCE.version, ids: candidate }).length >
      LIMITS.announceMessageMaxLength
    ) {
      messages.push(JSON.stringify({ v: ANNOUNCE.version, ids: chunk }));
      chunk = [id];
    } else {
      chunk = candidate;
    }
  }
  if (chunk.length > 0) {
    messages.push(JSON.stringify({ v: ANNOUNCE.version, ids: chunk }));
  }
  return messages;
}

export function announceScript(ids: readonly StructureId[]): string {
  return `import { system, world } from "@minecraft/server";

const MESSAGES = ${JSON.stringify(announceMessages(ids))};

function announce() {
  for (const message of MESSAGES) {
    system.sendScriptEvent("${ANNOUNCE.structuresEventId}", message);
  }
}

world.afterEvents.worldLoad.subscribe(announce);
system.afterEvents.scriptEventReceive.subscribe((event) => {
  if (event.id === "${ANNOUNCE.listRequestEventId}") announce();
});
`;
}
