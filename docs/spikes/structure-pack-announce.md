# Structure pack announcement spike (issue 3120)

On 2026-12-22, a listener pack on Bedrock Dedicated Server (BDS) 1.26.71.1 checked how to find another pack's structures and when its announcements arrive. The probe code was throwaway and was not merged. Git ignores `spike/`. [ADR 0274](../adr/0274-structure-packs-announce-their-structures-by-script-event.md) records the decisions and the announcement script.

## What was run

Each run used a fresh temporary directory mounted at `/data` in `structure-pack-probe-bds`. The image was `itzg/minecraft-bedrock-server@sha256:dbae8bd80befcf1b289de59834cecfbe33303cd64f2b58e1dafba6addb1db3a5`. No port was published and no player connected.

- `EULA=TRUE`, `LEVEL_NAME=probe`, `LEVEL_TYPE=FLAT`
- `CONTENT_LOG_CONSOLE_OUTPUT_ENABLED=true`, `CONTENT_LOG_FILE_ENABLED=true`

Before startup, the probe copied one version of the structure pack and the listener as folders into `behavior_packs/` under the temporary directory. It wrote `worlds/probe/world_behavior_packs.json` as an array with one object per pack, using the header UUID for `pack_id` and the header version for `version`. The structure pack came first except in `run-a2-exact.log` and `run-v2-b.log`. After collecting the console log through the listener's completion message, the probe stopped and removed the container and removed the temporary directory.

### Packs

Each `manifest.json` used `format_version` 2, the pack name as its description, `min_engine_version` `[1, 21, 100]` and one dependency, `@minecraft/server` `2.2.0`. The `data` and `script` modules both used the header version. The script language was `javascript`.

| Field        | Structure pack (both versions)         | Listener (pack B)                      |
| ------------ | -------------------------------------- | -------------------------------------- |
| Header name  | `probe_pack`                           | `listener`                             |
| Header UUID  | `7c97c0f9-f2df-5985-a828-43ffe63ab152` | `6b4bc444-5804-4e5a-923c-df04aae1362b` |
| Data UUID    | `982ffa54-fe1f-56fe-b7bb-bd8ebd283a2f` | `87c30e68-3808-4ca8-b66b-31dc45e46137` |
| Script UUID  | `57ee7204-f194-5ab2-9f74-a98c3a9cb561` | `1fe812a1-23a7-4fc4-9098-6ba822ae2b89` |
| Script entry | `scripts/announce.js`                  | `scripts/listener.js`                  |

Pack A (folder `probe_pack`, version `[2026, 1222, 27922]`) held `structures/probe_pack/marker.mcstructure` and `structures/flat_marker.mcstructure`. It used the script in ADR 0274 to send `{"v":1,"ids":["probe_pack:marker"]}` on `yasu_build:structures` at `worldLoad` and on each `yasu_build:list_structures` request. The second pack (folder `probe_pack_v2`, version `[2026, 1222, 28800]`) renamed the first file to `marker2.mcstructure` and announced `probe_pack:marker2`. Both kept the flat file unannounced.

A Node script wrote identical uncompressed little-endian NBT for each structure. The unnamed root compound held one stone block.

- `format_version` was int 1. `size` and `structure_world_origin` were int lists `[1, 1, 1]` and `[0, 0, 0]`.
- In the `structure` compound, `block_indices` was a list of two int lists `[0]` and `[-1]`. `entities` was an empty list of compounds.
- `structure.palette.default.block_palette` was a list containing one compound with string `name` set to `minecraft:stone`, an empty `states` compound and int `version` set to `0x01156400`. `structure.palette.default.block_position_data` was an empty compound.

### Listener

The `listener` folder held version `[1, 0, 0]` with no structures. Its script imported `system` and `world` from `@minecraft/server` and used `console.warn` for the probe lines.

1. At module load, subscribe to `system.afterEvents.scriptEventReceive`. Log `system.currentTick`, the event ID and the message, using the comparison below for length tests.
2. On `world.afterEvents.worldLoad`, log the tick and schedule a callback with `system.runTimeout` for 40 ticks later. Call `world.structureManager.get` for the four names in M1 and log each ID and size, then log `getPackStructureIds()`.
3. In that callback, call `system.sendScriptEvent("yasu_build:list_structures", "")`. Retry with `"list"` only if the empty send throws.
4. Starting five ticks later, send one `probe:len` event every five ticks with `String(n).padEnd(n, "x")` for `n` equal to 1800, 2048, 2049 and 4096. Log each send or exception. Use the first four received characters to look up the original string and compare the entire message. Log completion ten ticks after the last scheduled send.

## M1. Structure lookup

The listener resolved the namespace folder as `probe_pack:marker`. Both spellings of the flat file returned `mystructure:flat_marker`. Each structure measured 1 x 1 x 1, yet the listener's own list was empty.

`run-v2-a.log`

```text
[2026-12-22 09:48:30:840 WARN] [Scripting] [probe] get name=probe_pack:marker id=probe_pack:marker size={"z":1,"y":1,"x":1}
[2026-12-22 09:48:30:841 WARN] [Scripting] [probe] get name=probe_pack:marker2 id=undefined size=undefined
[2026-12-22 09:48:30:842 WARN] [Scripting] [probe] get name=mystructure:flat_marker id=mystructure:flat_marker size={"z":1,"y":1,"x":1}
[2026-12-22 09:48:30:842 WARN] [Scripting] [probe] get name=flat_marker id=mystructure:flat_marker size={"z":1,"y":1,"x":1}
[2026-12-22 09:48:30:843 WARN] [Scripting] [probe] getPackStructureIds ids=[]
```

## M2. Why the version changed

BDS ignored pack A with the HHMMSS version `[2026, 1222, 153045]` in both pack orders. The structure pack came first in `run-a.log`. The listener came first in `run-a2-exact.log`. The warnings identify pack A by UUID but print `1.0.0` even for the rejected versions.

`run-a.log`

```text
[2026-12-22 07:02:47:298 INFO] Version: 1.26.71.1
[2026-12-22 07:02:48:624 WARN] Configured pack (id: 7c97c0f9-f2df-5985-a828-43ffe63ab152, version: 1.0.0) was not found and was ignored
[2026-12-22 07:02:49:125 INFO] Pack Stack - [00] listener (id: 6b4bc444-5804-4e5a-923c-df04aae1362b, version: 1.0.0) @ behavior_packs/listener
[2026-12-22 07:03:05:149 WARN] [Scripting] [probe] get name=probe_pack:marker id=undefined size=undefined
```

`run-a2-exact.log`

```text
[2026-12-22 07:03:56:811 INFO] Version: 1.26.71.1
[2026-12-22 07:04:00:242 WARN] Configured pack (id: 7c97c0f9-f2df-5985-a828-43ffe63ab152, version: 1.0.0) was not found and was ignored
[2026-12-22 07:04:01:990 INFO] Pack Stack - [00] listener (id: 6b4bc444-5804-4e5a-923c-df04aae1362b, version: 1.0.0) @ behavior_packs/listener
[2026-12-22 07:04:20:492 WARN] [Scripting] [probe] get name=probe_pack:marker id=undefined size=undefined
```

The controls changed only pack A's version, updating the header, both modules and the world pack list together. `[1, 0, 0]` and `[2026, 1222, 65535]` loaded. BDS ignored `[2026, 1222, 65536]`.

`run-c1-1.0.0.log`

```text
[2026-12-22 07:04:38:583 INFO] Version: 1.26.71.1
[2026-12-22 07:04:40:339 INFO] Pack Stack - [00] probe_pack (id: 7c97c0f9-f2df-5985-a828-43ffe63ab152, version: 1.0.0) @ behavior_packs/probe_pack
[2026-12-22 07:04:40:339 INFO] Pack Stack - [01] listener (id: 6b4bc444-5804-4e5a-923c-df04aae1362b, version: 1.0.0) @ behavior_packs/listener
[2026-12-22 07:04:54:313 WARN] [Scripting] [probe] received tick=0 id=yasu_build:structures message="{\"v\":1,\"ids\":[\"probe_pack:marker\"]}"
```

`run-c2-65535.log`

```text
[2026-12-22 07:05:23:189 INFO] Version: 1.26.71.1
[2026-12-22 07:05:28:190 INFO] Pack Stack - [00] probe_pack (id: 7c97c0f9-f2df-5985-a828-43ffe63ab152, version: 2026.1222.65535) @ behavior_packs/probe_pack
[2026-12-22 07:05:28:190 INFO] Pack Stack - [01] listener (id: 6b4bc444-5804-4e5a-923c-df04aae1362b, version: 1.0.0) @ behavior_packs/listener
[2026-12-22 07:05:57:563 WARN] [Scripting] [probe] received tick=0 id=yasu_build:structures message="{\"v\":1,\"ids\":[\"probe_pack:marker\"]}"
```

`run-c3-65536.log`

```text
[2026-12-22 07:06:17:159 INFO] Version: 1.26.71.1
[2026-12-22 07:06:18:437 WARN] Configured pack (id: 7c97c0f9-f2df-5985-a828-43ffe63ab152, version: 1.0.0) was not found and was ignored
[2026-12-22 07:06:18:947 INFO] Pack Stack - [00] listener (id: 6b4bc444-5804-4e5a-923c-df04aae1362b, version: 1.0.0) @ behavior_packs/listener
[2026-12-22 07:06:41:361 WARN] [Scripting] [probe] get name=probe_pack:marker id=undefined size=undefined
```

The owner chose `[year, month * 100 + day, floor((hour * 3600 + minute * 60 + second) / 2)]` using UTC fields. Counting complete two-second intervals since midnight keeps the patch below 65535. The two versions encode 15:30:45 UTC and 16:00:00 UTC on 2026-12-22. The probe build script hard-codes both versions. It does not read the clock.

## M2 and M3. Pack order and the first announcement

Pack A loaded with its version-5 UUIDs in both orders without a manifest error or an ignored-pack warning. The listener received the announcement at tick 0 in each order.

`run-v2-a.log`

```text
[2026-12-22 09:48:13:010 INFO] Version: 1.26.71.1
[2026-12-22 09:48:14:860 INFO] Pack Stack - [00] probe_pack (id: 7c97c0f9-f2df-5985-a828-43ffe63ab152, version: 2026.1222.27922) @ behavior_packs/probe_pack
[2026-12-22 09:48:14:860 INFO] Pack Stack - [01] listener (id: 6b4bc444-5804-4e5a-923c-df04aae1362b, version: 1.0.0) @ behavior_packs/listener
[2026-12-22 09:48:15:890 WARN] [Scripting] [probe] listener loaded tick=0
[2026-12-22 09:48:28:968 WARN] [Scripting] [probe] worldLoad tick=0
[2026-12-22 09:48:28:972 WARN] [Scripting] [probe] received tick=0 id=yasu_build:structures message="{\"v\":1,\"ids\":[\"probe_pack:marker\"]}"
```

`run-v2-b.log`

```text
[2026-12-22 09:48:46:646 INFO] Version: 1.26.71.1
[2026-12-22 09:48:48:545 INFO] Pack Stack - [00] listener (id: 6b4bc444-5804-4e5a-923c-df04aae1362b, version: 1.0.0) @ behavior_packs/listener
[2026-12-22 09:48:48:546 INFO] Pack Stack - [01] probe_pack (id: 7c97c0f9-f2df-5985-a828-43ffe63ab152, version: 2026.1222.27922) @ behavior_packs/probe_pack
[2026-12-22 09:48:49:486 WARN] [Scripting] [probe] listener loaded tick=0
[2026-12-22 09:49:03:413 WARN] [Scripting] [probe] worldLoad tick=0
[2026-12-22 09:49:03:421 WARN] [Scripting] [probe] received tick=0 id=yasu_build:structures message="{\"v\":1,\"ids\":[\"probe_pack:marker\"]}"
```

## M4. Request and reply

The listener sent an empty request at tick 40 and received pack A's reply in the same tick in both orders.

`run-v2-a.log`

```text
[2026-12-22 09:48:30:843 WARN] [Scripting] [probe] sending list_structures tick=40 message=""
[2026-12-22 09:48:30:845 WARN] [Scripting] [probe] received tick=40 id=yasu_build:list_structures message=""
[2026-12-22 09:48:30:846 WARN] [Scripting] [probe] received tick=40 id=yasu_build:structures message="{\"v\":1,\"ids\":[\"probe_pack:marker\"]}"
```

`run-v2-b.log`

```text
[2026-12-22 09:49:05:293 WARN] [Scripting] [probe] sending list_structures tick=40 message=""
[2026-12-22 09:49:05:294 WARN] [Scripting] [probe] received tick=40 id=yasu_build:list_structures message=""
[2026-12-22 09:49:05:295 WARN] [Scripting] [probe] received tick=40 id=yasu_build:structures message="{\"v\":1,\"ids\":[\"probe_pack:marker\"]}"
```

## M5. Message lengths

All four messages arrived unchanged. ADR 0274 keeps the 1,800-character limit and splits longer lists across messages.

`run-v2-a.log`

```text
[2026-12-22 09:48:31:083 WARN] [Scripting] [probe] sent tick=45 id=probe:len length=1800
[2026-12-22 09:48:31:085 WARN] [Scripting] [probe] received tick=45 id=probe:len expected=1800 length=1800 match=true
[2026-12-22 09:48:31:332 WARN] [Scripting] [probe] sent tick=50 id=probe:len length=2048
[2026-12-22 09:48:31:333 WARN] [Scripting] [probe] received tick=50 id=probe:len expected=2048 length=2048 match=true
[2026-12-22 09:48:31:582 WARN] [Scripting] [probe] sent tick=55 id=probe:len length=2049
[2026-12-22 09:48:31:582 WARN] [Scripting] [probe] received tick=55 id=probe:len expected=2049 length=2049 match=true
[2026-12-22 09:48:31:832 WARN] [Scripting] [probe] sent tick=60 id=probe:len length=4096
[2026-12-22 09:48:31:832 WARN] [Scripting] [probe] received tick=60 id=probe:len expected=4096 length=4096 match=true
[2026-12-22 09:48:32:331 WARN] [Scripting] [probe] done
```

## Second pack (M1 to M4)

In a fresh world the second pack loaded, announced `probe_pack:marker2` at tick 0 and answered at tick 40. Only `marker2` resolved out of the two namespaced markers.

`run-v2-second.log`

```text
[2026-12-22 09:49:30:715 INFO] Version: 1.26.71.1
[2026-12-22 09:49:35:555 INFO] Pack Stack - [00] probe_pack (id: 7c97c0f9-f2df-5985-a828-43ffe63ab152, version: 2026.1222.28800) @ behavior_packs/probe_pack_v2
[2026-12-22 09:49:35:555 INFO] Pack Stack - [01] listener (id: 6b4bc444-5804-4e5a-923c-df04aae1362b, version: 1.0.0) @ behavior_packs/listener
[2026-12-22 09:49:53:198 WARN] [Scripting] [probe] worldLoad tick=0
[2026-12-22 09:49:53:204 WARN] [Scripting] [probe] received tick=0 id=yasu_build:structures message="{\"v\":1,\"ids\":[\"probe_pack:marker2\"]}"
[2026-12-22 09:49:55:061 WARN] [Scripting] [probe] get name=probe_pack:marker id=undefined size=undefined
[2026-12-22 09:49:55:066 WARN] [Scripting] [probe] get name=probe_pack:marker2 id=probe_pack:marker2 size={"z":1,"y":1,"x":1}
[2026-12-22 09:49:55:067 WARN] [Scripting] [probe] sending list_structures tick=40 message=""
[2026-12-22 09:49:55:068 WARN] [Scripting] [probe] received tick=40 id=yasu_build:list_structures message=""
[2026-12-22 09:49:55:068 WARN] [Scripting] [probe] received tick=40 id=yasu_build:structures message="{\"v\":1,\"ids\":[\"probe_pack:marker2\"]}"
```

## M6. Lookup cost

On 2026-12-22 (UTC), the probe for issue 3147 used the same image digest and setup as [What was run](#what-was-run). BDS reported 1.26.71.1. The probe did not use the dev BDS.

- `probe_pack` (header version `[2026, 1223, 21600]`) held 100 files from `structures/probe_pack/s000.mcstructure` to `s099.mcstructure`. Each was a 32 x 32 x 32 cube of solid stone. The ADR 0274 script announced all 100 identifiers in two messages of 1797 and 33 characters. The probe copy also logged module load, `worldLoad` and the cause of each announcement.
- `listener` (version `[1, 0, 0]`) logged module load, `worldLoad` and every received `yasu_build:structures` message. At module load it scheduled `system.run` to send an empty `yasu_build:list_structures` request.

Starting 40 ticks after each `worldLoad`, the listener ran ten repetitions, one per tick. It used `Date.now()` (1 ms resolution) to time two batches of `world.structureManager.get` calls separately. Every repetition found all 100 announced identifiers and none of the 400 missing identifiers (`probe_pack:missing000` to `probe_pack:missing399`).

The probe ran once in each pack order, then repeated both orders when the machine was quieter. No in-game test ran at the same time. The table lists runs in order. Load is the 18-core host's one-minute load average shortly before each container started. Times are the minimum / median / maximum of ten batch totals.

| Log                            | Load | Phase           | 100 announced (ms) | 400 missing (ms) |
| ------------------------------ | ---: | --------------- | -----------------: | ---------------: |
| `run-pack-first.log`           | 5.55 | First start     |        0 / 0 / 525 |     7 / 9.5 / 11 |
| `run-pack-first.log`           | 5.55 | After `/reload` |          0 / 0 / 1 |   11 / 11.5 / 17 |
| `run-listener-first.log`       | 3.28 | First start     |        0 / 0 / 524 |     7 / 9.5 / 11 |
| `run-listener-first.log`       | 3.28 | After `/reload` |          0 / 0 / 0 |    8 / 11.5 / 17 |
| `run-pack-first-quiet.log`     | 2.57 | First start     |        0 / 0 / 687 |    9 / 11.5 / 16 |
| `run-pack-first-quiet.log`     | 2.57 | After `/reload` |          0 / 0 / 1 |     11 / 11 / 17 |
| `run-listener-first-quiet.log` | 1.60 | First start     |        0 / 0 / 526 |     8 / 9.5 / 11 |
| `run-listener-first-quiet.log` | 1.60 | After `/reload` |          0 / 0 / 1 |     10 / 11 / 17 |

The 0 ms announced median in every run hides a one-time cost. At first start, resolving each structure for the first time took 524 to 687 ms in total. Every later repetition took 0 or 1 ms, including the first repetition after `/reload`.

`CACHE_LOOKUPS`: yes. The picker caches lookups of announced names. For each M6 run, we take the median of ten totals for announced names and the median of ten totals for missing identifiers. The rule calls for a cache when either median exceeds 10 ms, one fifth of a tick. The median for missing identifiers exceeded that threshold in one first-start run (11.5 ms in `run-pack-first-quiet.log`) and all four after-reload runs (11.5, 11.5, 11 and 11 ms). The other three first-start medians were 9.5 ms.

For context, the median of all 40 first-start missing totals was exactly 10 ms. Those totals tended to rise within a run. Across the four runs, the median was 8.5 ms for repetitions 1 to 5 and 11 ms for repetitions 6 to 10. The cause is unknown. A cache does not remove the 524 to 687 ms cost of resolving all 100 structures for the first time. These measurements cover a desktop host only. Costs on iPad and a Realm remain unknown.

### First-start totals

`run-pack-first.log`

```text
[2026-12-22 17:12:44:337 WARN] [Scripting] [probe] listener m6 announced totals=[525,0,0,0,0,0,0,0,1,0] min=0 median=0 max=525
[2026-12-22 17:12:44:338 WARN] [Scripting] [probe] listener m6 missing totals=[7,8,8,9,9,10,11,10,11,11] min=7 median=9.5 max=11
```

`run-listener-first.log`

```text
[2026-12-22 17:14:18:906 WARN] [Scripting] [probe] listener m6 announced totals=[524,0,0,0,0,1,0,0,0,0] min=0 median=0 max=524
[2026-12-22 17:14:18:906 WARN] [Scripting] [probe] listener m6 missing totals=[7,8,8,9,9,10,11,11,11,11] min=7 median=9.5 max=11
```

`run-pack-first-quiet.log`

```text
[2026-12-22 17:16:00:946 WARN] [Scripting] [probe] listener m6 announced totals=[687,0,1,0,0,0,0,0,0,0] min=0 median=0 max=687
[2026-12-22 17:16:00:946 WARN] [Scripting] [probe] listener m6 missing totals=[15,14,9,12,11,13,11,16,11,11] min=9 median=11.5 max=16
```

`run-listener-first-quiet.log`

```text
[2026-12-22 17:17:28:489 WARN] [Scripting] [probe] listener m6 announced totals=[526,0,0,0,0,0,0,0,0,0] min=0 median=0 max=526
[2026-12-22 17:17:28:489 WARN] [Scripting] [probe] listener m6 missing totals=[8,8,8,8,10,10,11,10,9,10] min=8 median=9.5 max=11
```

## M7. Reload

After the first measurements finished, the probe sent `reload` to the server console. In all four runs the scripts of both packs loaded again, both packs received `worldLoad` again and the structure pack announced its identifiers again on its own.

At first start and after reload, the pack answered the `system.run` request before its own `worldLoad` line, as the `cause=request` lines show. The listener received four messages each time, two from the request and two from `worldLoad`.

`REQUEST_ON_SCRIPT_START`: no. A listener that requests names only on `worldLoad` still gets the names after `/reload`. Its `worldLoad` fires again and the structure pack also announces on its own.

### First start

`run-pack-first.log`

```text
[2026-12-22 17:12:28:715 WARN] [Scripting] [probe] pack loaded tick=0
[2026-12-22 17:12:28:728 WARN] [Scripting] [probe] listener loaded tick=0
[2026-12-22 17:12:41:554 WARN] [Scripting] [probe] listener sent list_structures tick=0
[2026-12-22 17:12:41:564 WARN] [Scripting] [probe] pack announce cause=request tick=0 messages=2
[2026-12-22 17:12:41:569 WARN] [Scripting] [probe] pack worldLoad tick=0
[2026-12-22 17:12:41:569 WARN] [Scripting] [probe] pack announce cause=worldLoad tick=0 messages=2
[2026-12-22 17:12:41:571 WARN] [Scripting] [probe] listener worldLoad tick=0
[2026-12-22 17:12:41:575 WARN] [Scripting] [probe] listener received tick=0 ids=99 length=1797
[2026-12-22 17:12:41:576 WARN] [Scripting] [probe] listener received tick=0 ids=1 length=33
[2026-12-22 17:12:41:576 WARN] [Scripting] [probe] listener received tick=0 ids=99 length=1797
[2026-12-22 17:12:41:576 WARN] [Scripting] [probe] listener received tick=0 ids=1 length=33
```

`run-listener-first.log`

```text
[2026-12-22 17:14:03:091 WARN] [Scripting] [probe] listener loaded tick=0
[2026-12-22 17:14:03:101 WARN] [Scripting] [probe] pack loaded tick=0
[2026-12-22 17:14:16:132 WARN] [Scripting] [probe] listener sent list_structures tick=0
[2026-12-22 17:14:16:140 WARN] [Scripting] [probe] pack announce cause=request tick=0 messages=2
[2026-12-22 17:14:16:145 WARN] [Scripting] [probe] listener worldLoad tick=0
[2026-12-22 17:14:16:148 WARN] [Scripting] [probe] pack worldLoad tick=0
[2026-12-22 17:14:16:148 WARN] [Scripting] [probe] pack announce cause=worldLoad tick=0 messages=2
[2026-12-22 17:14:16:151 WARN] [Scripting] [probe] listener received tick=0 ids=99 length=1797
[2026-12-22 17:14:16:151 WARN] [Scripting] [probe] listener received tick=0 ids=1 length=33
[2026-12-22 17:14:16:151 WARN] [Scripting] [probe] listener received tick=0 ids=99 length=1797
[2026-12-22 17:14:16:151 WARN] [Scripting] [probe] listener received tick=0 ids=1 length=33
```

### After reload

`run-pack-first.log`

```text
[2026-12-22 17:12:55:152 WARN] [Scripting] [probe] pack loaded tick=263
[2026-12-22 17:12:55:156 WARN] [Scripting] [probe] listener loaded tick=263
[2026-12-22 17:12:55:164 INFO] Function and script files have been reloaded.
[2026-12-22 17:12:55:165 WARN] [Scripting] [probe] listener sent list_structures tick=263
[2026-12-22 17:12:55:165 WARN] [Scripting] [probe] pack announce cause=request tick=263 messages=2
[2026-12-22 17:12:55:165 WARN] [Scripting] [probe] pack worldLoad tick=263
[2026-12-22 17:12:55:165 WARN] [Scripting] [probe] pack announce cause=worldLoad tick=263 messages=2
[2026-12-22 17:12:55:165 WARN] [Scripting] [probe] listener worldLoad tick=263
[2026-12-22 17:12:55:165 WARN] [Scripting] [probe] listener received tick=263 ids=99 length=1797
[2026-12-22 17:12:55:165 WARN] [Scripting] [probe] listener received tick=263 ids=1 length=33
[2026-12-22 17:12:55:165 WARN] [Scripting] [probe] listener received tick=263 ids=99 length=1797
[2026-12-22 17:12:55:166 WARN] [Scripting] [probe] listener received tick=263 ids=1 length=33
```

`run-listener-first.log`

```text
[2026-12-22 17:14:29:531 WARN] [Scripting] [probe] listener loaded tick=259
[2026-12-22 17:14:29:536 WARN] [Scripting] [probe] pack loaded tick=259
[2026-12-22 17:14:29:543 INFO] Function and script files have been reloaded.
[2026-12-22 17:14:29:543 WARN] [Scripting] [probe] listener sent list_structures tick=259
[2026-12-22 17:14:29:544 WARN] [Scripting] [probe] pack announce cause=request tick=259 messages=2
[2026-12-22 17:14:29:544 WARN] [Scripting] [probe] listener worldLoad tick=259
[2026-12-22 17:14:29:544 WARN] [Scripting] [probe] pack worldLoad tick=259
[2026-12-22 17:14:29:544 WARN] [Scripting] [probe] pack announce cause=worldLoad tick=259 messages=2
[2026-12-22 17:14:29:544 WARN] [Scripting] [probe] listener received tick=259 ids=99 length=1797
[2026-12-22 17:14:29:544 WARN] [Scripting] [probe] listener received tick=259 ids=1 length=33
[2026-12-22 17:14:29:544 WARN] [Scripting] [probe] listener received tick=259 ids=99 length=1797
[2026-12-22 17:14:29:544 WARN] [Scripting] [probe] listener received tick=259 ids=1 length=33
```

## What was not measured

The folder runs did not test `.mcpack` import or replacement, iPad, a Realm, messages longer than 4,096 characters or a version boundary on the major or minor component. The [iPad checks](../manual-test.md#structure-pack-maker) remain open.
