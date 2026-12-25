import { type Entity, system, type Vector3, world } from "@minecraft/server";
import { cellCenter, cellOf } from "../../domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../domain/shared/ids";
import { SEAT_RETURN_REACH } from "../../domain/shared/seatReturn";
import { distance3 } from "../../domain/shared/vec";
import { asWarpPointId } from "../../domain/warp/ids";
import { chooseLanding, landingCandidates } from "../../domain/warp/landing";
import { toSnapshot } from "../../domain/warp/snapshot";
import { parseWarpName, warpNameKey } from "../../domain/warp/warpName";
import type { WarpPoint } from "../../domain/warp/warpPoint";
import { ROOF_TENT_TYPE } from "../../infrastructure/camp/identifiers";
import { TEST_ROOF_TENT_PLACE_EVENT } from "../../infrastructure/camp/testHooks/identifiers";
import {
  BEACH_CHAIR,
  FURNITURE_IDS,
} from "../../infrastructure/resort/identifiers";
import { ENTITY_TYPE } from "../../infrastructure/vehicle/bedrock/identifiers";
import { BedrockWarpWorld } from "../../infrastructure/warp/bedrock/bedrockWarpWorld";
import {
  WARP_BLOCK_TYPE,
  WARP_REGISTRY_COUNT,
  warpRegistryChunkKey,
} from "../../infrastructure/warp/identifiers";
import { DynamicPropertyWarpRegistryStore } from "../../infrastructure/warp/persistence/dynamicPropertyWarpRegistryStore";
import { type Arena, blockLoaded, wait, waitUntil, withCar } from "../arena";
import { withCleanup } from "../cleanup";
import type { Outcome } from "../outcome";

export function checkWarp(ok: boolean, detail: string): asserts ok {
  if (!ok) throw new Error(detail);
}

export async function warpNameNormalisation(): Promise<Outcome> {
  const cases = [
    ["§a\uff28o\u200bM\u0001e§", "\uff28oMe", "home"],
    ["My\t \nHome", "My Home", "my home"],
    ["A👩🏽‍🚀🇬🇧B", "AB", "ab"],
    ["1\ufe0f\u20e3#*\ufe0e", "1#*", "1#*"],
    ["§😀\u{20000}", "\u{20000}", "\u{20000}"],
    ["\u200b😀", undefined, undefined],
  ] as const;
  for (const [raw, expected, key] of cases) {
    const name = parseWarpName(raw);
    checkWarp(name === expected, `parse ${JSON.stringify(raw)} gave ${name}`);
    checkWarp((name && warpNameKey(name)) === key, `wrong key for ${raw}`);
  }
  return { pass: true, detail: `names=${cases.length}` };
}

export function warpPoint(a: Arena): WarpPoint {
  const name = parseWarpName("Warp fixture");
  if (!name) throw new Error("invalid fixture name");
  return {
    id: asWarpPointId("warp-fixture"),
    name,
    owner: "Warp probe",
    dimension: asDimensionId(a.dim.id),
    cell: cellOf(a.at(24, a.gy, 24)),
  };
}

// Properties belong to this test pack, not the production pack (ADR 0010).
// Preserve raw keys, including unreadable data and unpublished chunks.
export async function withWarpRegistry(
  run: (store: DynamicPropertyWarpRegistryStore) => Promise<Outcome>,
): Promise<Outcome> {
  const prefix = WARP_REGISTRY_COUNT.slice(0, -"count".length);
  const keys = () =>
    world.getDynamicPropertyIds().filter((key) => key.startsWith(prefix));
  const original = new Map(
    keys().map((key) => [key, world.getDynamicProperty(key)]),
  );
  return withCleanup(
    async () => {
      for (const key of keys()) world.setDynamicProperty(key, undefined);
      return await run(new DynamicPropertyWarpRegistryStore());
    },
    () => {
      for (const key of keys()) world.setDynamicProperty(key, undefined);
      for (const [key, value] of original) world.setDynamicProperty(key, value);
      checkWarp(
        keys().length === original.size &&
          keys().every(
            (key) =>
              JSON.stringify(world.getDynamicProperty(key)) ===
              JSON.stringify(original.get(key)),
          ),
        "registry restoration failed",
      );
    },
  );
}

export async function warpRegistryStore(a: Arena): Promise<Outcome> {
  return withWarpRegistry(async (store) => {
    const small = { points: [warpPoint(a)] };
    const name = parseWarpName("N".repeat(32));
    if (!name) throw new Error("invalid large fixture name");
    const large = {
      points: Array.from({ length: 64 }, (_, i) => ({
        ...warpPoint(a),
        id: asWarpPointId(`warp-round-trip-${i}`),
        name,
        owner: "Registry round trip owner",
        cell: cellOf(a.at(20 + i, a.gy, 20)),
      })),
    };
    const length = JSON.stringify(toSnapshot(large)).length;
    checkWarp(length > 10_000, `fixture must span chunks: ${length}`);
    world.setDynamicProperty(warpRegistryChunkKey(0, 99), "orphan");
    world.setDynamicProperty(warpRegistryChunkKey(1, 99), "orphan");
    let bank: 0 | 1 = 0;
    const measurements: string[] = [];
    for (const registry of [small, large, small]) {
      store.save(registry);
      checkWarp(
        JSON.stringify(store.load()) === JSON.stringify(registry),
        "registry round trip differs",
      );
      const published = world.getDynamicProperty(WARP_REGISTRY_COUNT);
      const count = Math.ceil(
        JSON.stringify(toSnapshot(registry)).length / 10_000,
      );
      checkWarp(published === `${bank}:${count}`, `published=${published}`);
      for (let i = 0; i < count; i++) {
        const chunk = world.getDynamicProperty(warpRegistryChunkKey(bank, i));
        checkWarp(
          typeof chunk === "string" && chunk.length <= 10_000,
          `chunk ${i} invalid`,
        );
      }
      const prefix = WARP_REGISTRY_COUNT.slice(0, -"count".length);
      const keys = world
        .getDynamicPropertyIds()
        .filter((id) => id.startsWith(prefix));
      checkWarp(
        keys.length === count + 1,
        `unexpected registry keys: ${keys.join(",")}`,
      );
      measurements.push(String(published));
      bank = bank === 0 ? 1 : 0;
    }
    return {
      pass: true,
      detail: `small/large/small=${measurements.join(",")}; large_utf16=${length}; unreferenced chunks deleted`,
    };
  });
}

export function sameWarpPosition(a: Vector3, b: Vector3): boolean {
  return (
    Math.abs(a.x - b.x) < 0.01 &&
    Math.abs(a.y - b.y) < 0.01 &&
    Math.abs(a.z - b.z) < 0.01
  );
}

function summon(a: Arena): Entity {
  const location = a.at(22.5, a.gy, 22.5);
  const before = new Set(
    a.dim.getEntities({ type: "minecraft:armor_stand" }).map((e) => e.id),
  );
  a.dim.runCommand(
    `summon minecraft:armor_stand ${location.x} ${location.y} ${location.z}`,
  );
  const entity = a.dim
    .getEntities({ type: "minecraft:armor_stand", location, maxDistance: 2 })
    .find((e) => !before.has(e.id));
  if (!entity) throw new Error("missing summoned armor stand");
  return entity;
}

function farPoint(a: Arena): WarpPoint {
  return {
    ...warpPoint(a),
    cell: cellOf({ x: 1_000_000 + a.lane.index * 1024, y: a.gy, z: 1_000_000 }),
  };
}

export async function warpWorld(a: Arena): Promise<Outcome> {
  const adapter = new BedrockWarpWorld();
  const point = warpPoint(a);
  let entity: Entity | undefined;
  const clear = () =>
    a.dim.runCommand(`fill ${a.box(22, a.gy, 22, 26, a.gy + 3, 26)} air`);
  return withCleanup(
    async () => {
      clear();
      a.dim.runCommand(
        `fill ${a.box(22, a.gy - 1, 22, 26, a.gy - 1, 26)} stone`,
      );
      a.dim.getBlock(point.cell)?.setType(WARP_BLOCK_TYPE);
      checkWarp(
        adapter.presence(point) === "present",
        "warp block not present",
      );
      const pick = () =>
        chooseLanding(point.cell, (cell) =>
          adapter.isStandable(point.dimension, cell),
        );
      const top = cellOf({ ...point.cell, y: point.cell.y + 1 });
      checkWarp(
        adapter.isStandable(point.dimension, top) &&
          sameWarpPosition(pick(), top),
        "clear top landing",
      );
      a.dim.getBlock(top)?.setType("minecraft:stone");
      checkWarp(
        sameWarpPosition(
          pick(),
          cellOf({ ...point.cell, x: point.cell.x - 1 }),
        ),
        "blocked top must choose west side",
      );
      a.dim.runCommand(
        `fill ${a.box(22, a.gy + 1, 22, 26, a.gy + 1, 26)} stone`,
      );
      const outer = cellOf({ ...point.cell, x: point.cell.x + 2 });
      const outerHead = a.dim.getBlock(cellOf({ ...outer, y: outer.y + 1 }));
      outerHead?.setType("minecraft:air");
      checkWarp(sameWarpPosition(pick(), outer), "must land two blocks away");
      outerHead?.setType("minecraft:stone");
      checkWarp(
        landingCandidates(point.cell).every(
          (cell) => !adapter.isStandable(point.dimension, cell),
        ),
        "fallback fixture has a standable cell",
      );
      checkWarp(sameWarpPosition(pick(), top), "fallback must be top");
      a.dim.getBlock(point.cell)?.setType("minecraft:stone");
      checkWarp(adapter.presence(point) === "gone", "stone must be gone");
      checkWarp(
        adapter.presence(farPoint(a)) === "unloaded",
        "far fixture is loaded",
      );
      clear();
      a.dim.getBlock(point.cell)?.setType(WARP_BLOCK_TYPE);
      entity = summon(a);
      entity.setRotation({ x: 0, y: 37 });
      const rotation = entity.getRotation();
      const feet = pick();
      const target = cellCenter(feet);
      // The adapter accepts players only; this headless check measures the engine call.
      entity.teleport(target, { dimension: a.dim });
      checkWarp(
        sameWarpPosition(entity.location, target),
        "entity teleport location",
      );
      checkWarp(
        Math.abs(entity.getRotation().y - rotation.y) < 0.01 &&
          Math.abs(entity.getRotation().x - rotation.x) < 0.01,
        "entity teleport rotation",
      );
      return {
        pass: true,
        detail:
          "presence=present/gone/unloaded; landing=top/west/two blocks away/fallback; entity teleport location and rotation kept",
      };
    },
    () =>
      withCleanup(
        async () => {
          if (entity?.isValid) entity.remove();
        },
        () => {
          clear();
        },
      ),
  );
}

export async function warpEngineProbes(a: Arena): Promise<Outcome> {
  const lines: string[] = [];
  let entity: Entity | undefined;
  let entityId: string | undefined;
  const point = farPoint(a);
  const clear = () =>
    a.dim.runCommand(`fill ${a.box(20, a.gy, 20, 26, a.gy + 2, 24)} air`);
  return withCleanup(
    async () => {
      clear();
      // A stone control distinguishes an immovable warp block from an unpowered piston.
      for (const [label, block] of [
        ["control", "minecraft:stone"],
        ["warp", WARP_BLOCK_TYPE],
      ] as const) {
        clear();
        a.dim.runCommand(
          `setblock ${a.xyz(22, a.gy, 22)} piston ["facing_direction"=4]`,
        );
        a.dim.runCommand(`setblock ${a.xyz(23, a.gy, 22)} ${block}`);
        a.dim.runCommand(`setblock ${a.xyz(21, a.gy, 22)} redstone_block`);
        await wait(20);
        const source = a.dim.getBlock(a.at(23, a.gy, 22))?.typeId;
        const destination = a.dim.getBlock(a.at(24, a.gy, 22))?.typeId;
        if (label === "control")
          checkWarp(
            source === "minecraft:piston_arm_collision" &&
              destination === block,
            `piston control did not extend and push stone: ${source}/${destination}`,
          );
        else
          checkWarp(
            source === block && destination !== block,
            `warp block moved: ${source}/${destination}`,
          );
        lines.push(
          `piston_${label}: moved=${destination === block}; source=${source}; destination=${destination}`,
        );
      }
      checkWarp(
        new BedrockWarpWorld().presence(point) === "unloaded",
        "teleport probe destination is already loaded",
      );
      entity = summon(a);
      entityId = entity.id;
      try {
        entity.teleport(cellCenter(point.cell), { dimension: a.dim });
        lines.push("unloaded_teleport: succeeded");
      } catch (error) {
        lines.push(`unloaded_teleport: threw ${String(error)}`);
      }
      try {
        lines.push(
          `unloaded_teleport_immediate: valid=${entity.isValid}; location=${JSON.stringify(entity.location)}`,
        );
      } catch (error) {
        lines.push(`unloaded_teleport_immediate: unavailable ${String(error)}`);
      }
      return {
        pass: true,
        detail: "engine observations; copy results to ADR 0249 after a run",
        lines,
      };
    },
    () =>
      withCleanup(
        async () => {
          if (entity?.isValid) entity.remove();
          else if (entityId !== undefined) {
            // An invalid handle may be unloaded, not destroyed. Load only after measuring.
            const area = `warp_probe_cleanup_${a.lane.index}`;
            const { x, y, z } = point.cell;
            let added = false;
            await withCleanup(
              async () => {
                const result = a.dim.runCommand(
                  `tickingarea add circle ${x} ${y} ${z} 1 ${area} true`,
                );
                checkWarp(
                  result.successCount > 0,
                  "probe cleanup ticking area failed",
                );
                added = true;
                checkWarp(
                  await waitUntil(40, () => blockLoaded(a.dim, point.cell)),
                  "probe cleanup destination did not load",
                );
                await wait(2);
                const remaining = a.dim
                  .getEntities()
                  .find((candidate) => candidate.id === entityId);
                if (remaining) remaining.remove();
                lines.push(
                  `unloaded_teleport_cleanup: ${remaining ? "removed after loading" : "no surviving entity at loaded destination"}`,
                );
              },
              () => {
                if (added) a.dim.runCommand(`tickingarea remove ${area}`);
              },
            );
          }
        },
        () => {
          clear();
        },
      ),
  );
}

export async function warpSeatedTeleportProbe(a: Arena): Promise<Outcome> {
  const players = world.getAllPlayers();
  const [player] = players;
  checkWarp(!!player && players.length === 1, "Connect one player");
  const riding = () => player.getComponent("minecraft:riding");
  checkWarp(!riding(), "Start unmounted");
  const home = player.location;
  const dimension = player.dimension;
  const rotation = player.getRotation();
  const lines: string[] = [];
  const start = system.currentTick;
  const failures: string[] = [];
  const mount = async (seat: Entity) => {
    player.teleport(seat.location, { dimension: a.dim });
    await wait(2);
    checkWarp(
      await waitUntil(
        100,
        () => !!seat.getComponent("minecraft:rideable")?.addRider(player),
      ),
      `Could not mount ${seat.typeId}`,
    );
    await wait(2);
    checkWarp(
      riding()?.entityRidingOn?.id === seat.id,
      "Rider lost before measurement",
    );
  };
  const dismount = async (seat: Entity, label: string) => {
    await mount(seat);
    player.sendMessage(`${label}: sneak now, then release and stand still`);
    const left = await waitUntil(200, () => !riding());
    if (!left) {
      failures.push(`${label} dismount not observed`);
      seat.getComponent("minecraft:rideable")?.ejectRider(player);
      await wait(5);
      return;
    }
    const observe = (when: string) => {
      const location = player.location;
      const distance = distance3(location, seat.location);
      lines.push(
        `${label} dismount ${when} location=${JSON.stringify(location)} distance=${distance}`,
      );
      if (distance > SEAT_RETURN_REACH) {
        failures.push(
          `${label} dismount ${when} beyond reach (${distance} blocks)`,
        );
      }
    };
    observe("first observation");
    await wait(5);
    observe("5 ticks later");
  };
  const nether = world.getDimension("nether");
  const area = "warp_seated_probe";
  const origin = a.at(22.5, a.gy, 22.5);
  let added = false;
  try {
    // Find solid footing without altering terrain in the other dimension.
    added =
      nether.runCommand(`tickingarea add circle 0 64 0 1 ${area} true`)
        .successCount > 0;
    checkWarp(
      added &&
        (await waitUntil(40, () => blockLoaded(nether, { x: 0, y: 64, z: 0 }))),
      "Nether probe area unavailable",
    );
    const adapter = new BedrockWarpWorld();
    const netherId = asDimensionId(nether.id);
    const other = [0, 4, 8, 12]
      .flatMap((x) =>
        Array.from({ length: 110 }, (_, i) => cellOf({ x, y: 115 - i, z: x })),
      )
      .find((cell) => adapter.isStandable(netherId, cell));
    checkWarp(!!other, "No safe Nether landing");
    const toilet = a.dim.spawnEntity(FURNITURE_IDS.toilet.entity, origin);
    try {
      const targets = [
        [a.dim, cellOf(a.at(34, a.gy, 22))],
        [nether, other],
      ] as const;
      for (const [destination, feet] of targets) {
        const target = cellCenter(feet);
        await mount(toilet);
        try {
          player.teleport(target, { dimension: destination });
        } catch (error) {
          lines.push(`${destination.id} teleport threw ${String(error)}`);
        }
        for (const tick of [1, 5]) {
          await wait(tick === 1 ? 1 : 4);
          const arrived =
            player.dimension.id === destination.id &&
            sameWarpPosition(player.location, target);
          lines.push(
            `${destination.id} tick=${tick} atTarget=${arrived} riding=${!!riding()} location=${JSON.stringify(player.location)}`,
          );
        }
        if (riding())
          toilet.getComponent("minecraft:rideable")?.ejectRider(player);
      }
      for (const [destination, feet] of targets) {
        await mount(toilet);
        const warped = adapter.teleport(
          asPlayerId(player.id),
          asDimensionId(destination.id),
          feet,
        );
        await wait(5);
        const arrived =
          player.dimension.id === destination.id &&
          sameWarpPosition(player.location, cellCenter(feet));
        const mounted = !!riding();
        if (!warped || !arrived || mounted) {
          failures.push(
            `BedrockWarpWorld.teleport to ${destination.id} tick=5 success=${warped} atTarget=${arrived} riding=${mounted}`,
          );
        }
        if (mounted)
          toilet.getComponent("minecraft:rideable")?.ejectRider(player);
      }
      await dismount(toilet, "Toilet");
    } finally {
      if (toilet.isValid) toilet.remove();
    }
    const chair = a.dim.spawnEntity(BEACH_CHAIR, origin);
    try {
      await dismount(chair, "Beach Chair");
    } finally {
      if (chair.isValid) chair.remove();
    }
    for (const type of [ENTITY_TYPE.suv, ENTITY_TYPE.camper]) {
      await withCar(
        a,
        80.5,
        40.5,
        0,
        async (host) => {
          await wait(5);
          const tents = () =>
            a.dim.getEntities({
              type: ROOF_TENT_TYPE,
              location: host.location,
              maxDistance: 6,
            });
          const existing = new Set(tents().map((tent) => tent.id));
          system.sendScriptEvent(TEST_ROOF_TENT_PLACE_EVENT, host.id);
          await wait(5);
          const tent = tents().find((candidate) => !existing.has(candidate.id));
          checkWarp(!!tent, `Missing roof tent on ${type}`);
          try {
            await dismount(tent, `${type} roof tent`);
          } finally {
            if (tent.isValid) tent.remove();
          }
        },
        type,
      );
    }
    return {
      pass: failures.length === 0,
      detail: `Seated teleport observations in ${system.currentTick - start} ticks, failures: ${failures.join(", ") || "none"}`,
      lines,
    };
  } finally {
    try {
      if (player.isValid) player.teleport(home, { dimension, rotation });
    } finally {
      if (added) nether.runCommand(`tickingarea remove ${area}`);
    }
  }
}
