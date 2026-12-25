# 0274. Structure packs announce their structures by script event

- Status: Proposed
- Acceptance condition: The Ride add-on lists announced structures in the Structure Placer and the owner verifies it on iPad and a Realm.
- Date: 2026-12-22
- Related: [0272](0272-place-loaded-structures-centered-in-front-of-the-player.md)
- Related: [0273](0273-keep-the-structure-pack-maker-page-in-site-apart-from-the-add-on.md)

## Context

`getPackStructureIds()` lists only the calling pack's structures. The Structure Placer can resolve another pack's structure if it knows the identifier (0272). Structure Pack Maker knows those identifiers when it builds the pack (0273).

### Findings on BDS 1.26.71.1

On 2026-12-22, a throwaway server loaded the packs as folders under `behavior_packs` in a flat world with no player connected. The probe did not test `.mcpack` import.

- **M1.** The listener resolved `structures/probe_pack/marker.mcstructure` as `probe_pack:marker` (1 x 1 x 1) and `structures/flat_marker.mcstructure` as `mystructure:flat_marker`. Its `getPackStructureIds()` returned `[]`.
- **M2.** BDS ignored the pack with the HHMMSS patch `153045`. Patch `65535` loaded and `65536` did not. Only the patch boundary was tested. With seconds since midnight UTC divided by two and rounded down, pack A (`2026.1222.27922`, version-5 UUIDs) loaded in both pack orders without an error or an ignored-pack warning. The second pack (`2026.1222.28800`) loaded and announced `probe_pack:marker2`.
- **M3.** The listener subscribed at module load and received the `worldLoad` announcement at tick 0 in both pack orders.
- **M4.** The listener sent `yasu_build:list_structures` at tick 40 and received pack A's reply in the same tick.
- **M5.** The listener sent itself messages of 1,800, 2,048, 2,049 and 4,096 characters. All arrived unchanged. The probe tested no longer messages.
- **M6.** The median for 100 announced lookups was 0 ms. Resolving all 100 for the first time cost 524 to 687 ms once per start. A cache does not remove that cost. For 400 missing identifiers, the first-start medians were 9.5, 9.5, 11.5 and 9.5 ms. After reload, they were 11.5, 11.5, 11 and 11 ms. We measured only a desktop host. The picker caches lookups of announced names when either median (announced or missing) exceeds 10 ms, one fifth of a tick. The median for missing identifiers exceeded this threshold in one first-start run and all four after-reload runs. `CACHE_LOOKUPS`: yes.
- **M7.** After `/reload`, `worldLoad` fired again in both packs and the structure pack announced again on its own. At module load, the listener scheduled a request with `system.run`. At first start and after reload, the structure pack answered before its own `worldLoad`. The listener received the reply only after `worldLoad` had fired in both packs. The add-on needs no extra request at script start because a request only on `worldLoad` suffices. `REQUEST_ON_SCRIPT_START`: no.

## Decision

1. Each generated pack announces its own structure identifiers through `system.sendScriptEvent`. The event ID is `yasu_build:structures` and the JSON message has the form `{"v":1,"ids":[...]}`.
2. Announce after the world loads and on every `yasu_build:list_structures` request.
3. Limit each JSON message to 1,800 characters. Split a longer list across several messages, each with its own `v` and `ids`.
4. Ride subscribes at module load to `yasu_build:structures` from the Server source only. It silently ignores malformed JSON and requires an object with numeric `v` equal to 1 and an `ids` array. It ignores extra fields and checks entries individually, keeping strings of 1 to 128 characters after trimming. It keeps the first 400 distinct names in arrival order in memory for the world session and warns once in the console when another distinct name does not fit. From then until the scripts reload or the server restarts, the first picker form shows every player the limit and explains how to load a dropped structure by typing its name. This bounds memory and prevents removed packs from leaving stale names. Ride sends one `yasu_build:list_structures` request with an empty message on `worldLoad`. M7 rules out the need for a separate script-start request. Names remain unverified on receipt. The first form lists up to 40 announced namespaces in name order without checking identifiers. Choosing one opens a second form with up to 100 distinct structures in that namespace, including engine rows (ADR 0272). Check announcements with `world.structureManager.get` as needed and cache hits and misses. Only resolved structures get buttons.
5. Use a namespace folder. Store `<pack>:<name>` at `structures/<pack>/<name>.mcstructure`.
6. Set the pack and module versions to `[year, month * 100 + day, floor((hour * 3600 + minute * 60 + second) / 2)]` using UTC fields.
7. Use this template for `scripts/announce.js`. Generate only the `MESSAGES` array, shown here for pack A.

```text
import { system, world } from "@minecraft/server";

const MESSAGES = ["{\"v\":1,\"ids\":[\"probe_pack:marker\"]}"];

function announce() {
  for (const message of MESSAGES) {
    system.sendScriptEvent("yasu_build:structures", message);
  }
}

world.afterEvents.worldLoad.subscribe(announce);
system.afterEvents.scriptEventReceive.subscribe((event) => {
  if (event.id === "yasu_build:list_structures") announce();
});
```

## Consequences

Generate a pack once per set of structures. Two builds in the same two-second interval share a version. Ride lists announced structures in the Structure Placer picker when their identifiers resolve. The picker looks up each announced name at most once until the world restarts or the scripts reload, so changes in whether a name resolves do not affect the list before then. Import and re-import on iPad and operation on a Realm remain unverified.
