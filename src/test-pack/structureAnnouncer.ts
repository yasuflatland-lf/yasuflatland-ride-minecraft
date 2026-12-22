import { system, world } from "@minecraft/server";

export const ANNOUNCED_MARKER = "yasu_ride_test:announce_marker";
let requests = 0;

export function listRequestCount(): number {
  return requests;
}

// Generated packs cannot import the add-on, so their stand-in uses literal event IDs too (ADR 0273).
function announce(): void {
  system.sendScriptEvent(
    "yasu_build:structures",
    JSON.stringify({ v: 1, ids: [ANNOUNCED_MARKER] }),
  );
}

world.afterEvents.worldLoad.subscribe(announce);
system.afterEvents.scriptEventReceive.subscribe((event) => {
  if (event.id === "yasu_build:list_structures") {
    requests++;
    announce();
  }
});
