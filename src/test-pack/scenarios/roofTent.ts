import { type Entity, system } from "@minecraft/server";
import { SUV_PACK_CONTRACT } from "../../../tests/support/packContract";
import { entranceWorld } from "../../domain/camp/roofTent/access";
import { ROOF_TENT_SPEC } from "../../domain/camp/spec";
import { PAINTS } from "../../domain/shared/paint";
import type { RoofTentMount } from "../../domain/shared/roofTent";
import { length } from "../../domain/shared/vec";
import { CAMPER_PROFILE } from "../../domain/vehicle/kinds/camper/profile";
import { SUV_PROFILE } from "../../domain/vehicle/kinds/suv/profile";
import { SUV_SPEC } from "../../domain/vehicle/kinds/suv/spec";
import { SPEC } from "../../domain/vehicle/spec";
import {
  ROOF_TENT_ITEM,
  ROOF_TENT_LADDER_PROPERTY,
  ROOF_TENT_OCCUPIED_PROPERTY,
  ROOF_TENT_TYPE,
} from "../../infrastructure/camp/identifiers";
import {
  TEST_ROOF_TENT_HIT_EVENT,
  TEST_ROOF_TENT_HOST_REMOVE_EVENT,
  TEST_ROOF_TENT_OCCUPANT_SEAT_EVENT,
  TEST_ROOF_TENT_PLACE_EVENT,
} from "../../infrastructure/camp/testHooks/identifiers";
import { paintEvent } from "../../infrastructure/shared/dyes";
import { ENTITY_TYPE } from "../../infrastructure/vehicle/bedrock/identifiers";
import {
  type Arena,
  clearInput,
  drive,
  spawnCar,
  wait,
  waitUntil,
} from "../arena";
import { type Outcome, runCourse, type StepSink } from "../outcome";
import { summonCow } from "./shared";
import { PAINT_VARIANT } from "./support/paintContract";
import { ROOF_TENT_FAMILY } from "./support/tentContract";

// Mirror roof_tent.se.json suv_bounds for the raised shell.
const SUV_BOUNDS_HALF_WIDTH = 2.6;
const SUV_BOUNDS_HALF_HEIGHT = 0.85;

// Clear of the camp fixtures and the parked camper; all queries stay in this lane.
const SPOT = { x: 80.5, z: 40.5 };
const near = (a: Arena, type: string) =>
  a.dim.getEntities({
    type,
    location: a.at(SPOT.x, a.gy, SPOT.z),
    maxDistance: 12,
  });
const tents = (a: Arena) => near(a, ROOF_TENT_TYPE);
const drops = (a: Arena) =>
  near(a, "minecraft:item").filter(
    (entity) =>
      entity.getComponent("minecraft:item")?.itemStack.typeId ===
      ROOF_TENT_ITEM,
  );
const returned = (a: Arena) =>
  drops(a).reduce(
    (sum, entity) =>
      sum + (entity.getComponent("minecraft:item")?.itemStack.amount ?? 0),
    0,
  );
async function send(event: string, message: string, ticks = 5): Promise<void> {
  system.sendScriptEvent(event, message);
  await wait(ticks);
}
function contract(
  tent: Entity,
  { shell, ladder }: Pick<RoofTentMount, "shell" | "ladder">,
): boolean {
  const { extent } = tent.getAABB();
  return (
    tent.matches({ families: [ROOF_TENT_FAMILY, "inanimate"] }) &&
    tent.getComponent("minecraft:health")?.currentValue === 20 &&
    tent.getComponent("minecraft:variant") !== undefined &&
    tent.getComponent("minecraft:rideable")?.seatCount === 1 &&
    tent.getProperty(ROOF_TENT_LADDER_PROPERTY) === ladder &&
    Math.abs(extent.x - (shell === "raised" ? SUV_BOUNDS_HALF_WIDTH : 1)) <
      0.01 &&
    Math.abs(extent.z - (shell === "raised" ? SUV_BOUNDS_HALF_WIDTH : 1)) <
      0.01 &&
    Math.abs(extent.y - (shell === "raised" ? SUV_BOUNDS_HALF_HEIGHT : 0.6)) <
      0.01
  );
}
function clean(a: Arena): void {
  for (const entity of [...tents(a), ...drops(a)]) entity.remove();
}

async function hosted(a: Arena, camper: boolean): Promise<Outcome> {
  const host = spawnCar(
    a,
    SPOT.x,
    SPOT.z,
    0,
    camper ? ENTITY_TYPE.camper : ENTITY_TYPE.suv,
  );
  let cow: Entity | undefined;
  try {
    await wait(5);
    await send(TEST_ROOF_TENT_PLACE_EVENT, host.id);
    const tent = tents(a)[0];
    if (!tent) return { pass: false, detail: "roof tent not placed" };
    const mount = (camper ? CAMPER_PROFILE : SUV_PROFILE).roofTent;
    const onRoof =
      mount !== undefined &&
      Math.abs(tent.location.y - host.location.y - mount.roofHeight) < 0.05 &&
      Math.abs(tent.location.x - host.location.x - mount.anchor.x) < 0.05 &&
      Math.abs(tent.location.z - host.location.z - mount.anchor.z) < 0.05;
    let leftOverhang = true;
    let rightInset = true;
    let footOutside = true;
    if (!camper) {
      leftOverhang = false;
      rightInset = false;
      footOutside = false;
      if (mount) {
        const shellHalf = SUV_PACK_CONTRACT.roofTentShellHalfWidth;
        leftOverhang =
          mount.anchor.x + shellHalf > SUV_SPEC.bodyHalfWidth + 0.05;
        rightInset =
          Math.abs(
            mount.anchor.x -
              shellHalf +
              SUV_PACK_CONTRACT.roofTentHardtopHalfWidth,
          ) < 0.05;
        const foot = entranceWorld(mount, {
          location: host.location,
          yaw: host.getRotation().y,
        });
        const { center, extent } = host.getAABB();
        const dx = Math.max(0, Math.abs(foot.x - center.x) - extent.x);
        const dz = Math.max(0, Math.abs(foot.z - center.z) - extent.z);
        footOutside = Math.hypot(dx, dz) >= 0.9;
      }
    }
    const valid = mount !== undefined && contract(tent, mount);
    await send(TEST_ROOF_TENT_PLACE_EVENT, host.id);
    const refused = tents(a).length === 1 && tents(a)[0]?.id === tent.id;
    let seated = true;
    let outside = true;
    if (camper) {
      cow = summonCow(a, SPOT.x + 6, SPOT.z);
      if (!cow) return { pass: false, detail: "cow not summoned" };
      cow.addEffect("slowness", 200, { amplifier: 255, showParticles: false });
      const rider = cow;
      const seatRider = async (): Promise<boolean> => {
        await send(
          TEST_ROOF_TENT_OCCUPANT_SEAT_EVENT,
          `${tent.id} ${rider.id}`,
          2,
        );
        return (
          tent.getProperty(ROOF_TENT_OCCUPIED_PROPERTY) === true &&
          Math.hypot(
            rider.location.x - tent.location.x,
            rider.location.z - tent.location.z,
          ) < 1 &&
          rider.location.y >= tent.location.y - 0.6
        );
      };
      // A restore scan can eject the cow during the 2-tick wait.
      // The immediate retry finishes before the next scan 20 ticks later.
      seated = (await seatRider()) || (await seatRider());
      const bounds = host.getAABB();
      await send(TEST_ROOF_TENT_HOST_REMOVE_EVENT, host.id, 8);
      outside =
        cow.isValid &&
        Math.abs(cow.location.y - a.gy) < 0.2 &&
        !host.isValid &&
        (Math.abs(cow.location.x - bounds.center.x) > bounds.extent.x ||
          Math.abs(cow.location.z - bounds.center.z) > bounds.extent.z);
    } else {
      await wait(8);
      const speed = host.isValid ? length(host.getVelocity()) : undefined;
      const tentValid = tent.isValid;
      const hostedTent = tents(a).some((entity) => entity.id === tent.id);
      const dropCount = returned(a);
      if (
        speed === undefined ||
        speed > SPEC.hostMovingSpeed ||
        !tentValid ||
        !hostedTent ||
        dropCount !== 0
      )
        return {
          pass: false,
          detail: `expected a parked SUV speed=${speed} tentValid=${tentValid} hostedTent=${hostedTent} drops=${dropCount}`,
        };

      drive(host, 0, 1);
      const moved = await waitUntil(
        10,
        () => host.isValid && length(host.getVelocity()) > SPEC.hostMovingSpeed,
      );
      if (!moved)
        return {
          pass: false,
          detail: `SUV did not start moving speed=${host.isValid ? length(host.getVelocity()) : "unavailable"}`,
        };
      await wait(ROOF_TENT_SPEC.hostCheckTicks + 1);
      if (!host.isValid) return { pass: false, detail: "SUV disappeared" };
    }
    const gone = !tent.isValid && tents(a).length === 0;
    const items = returned(a);
    return {
      pass:
        onRoof &&
        leftOverhang &&
        rightInset &&
        footOutside &&
        valid &&
        refused &&
        seated &&
        outside &&
        gone &&
        items === 1,
      detail: `roof=${onRoof}${camper ? ` seated=${seated} outside=${outside}` : ` leftOverhang=${leftOverhang} rightInset=${rightInset} footOutside=${footOutside}`} contract=${valid} duplicateRefused=${refused} gone=${gone} items=${items}`,
    };
  } finally {
    if (!camper) clearInput(host);
    if (cow?.isValid) cow.remove();
    clean(a);
    if (host.isValid) host.remove();
    await wait(2);
    clean(a);
  }
}

async function ground(a: Arena): Promise<Outcome> {
  try {
    await send(
      TEST_ROOF_TENT_PLACE_EVENT,
      `${a.xyz(Math.floor(SPOT.x), a.gy - 1, Math.floor(SPOT.z))} 0`,
    );
    const tent = tents(a)[0];
    if (!tent) return { pass: false, detail: "ground tent not placed" };
    const valid =
      contract(tent, { shell: "flat", ladder: false }) &&
      Math.abs(tent.location.y - a.gy) < 0.01;
    const wrong: string[] = [];
    for (const paint of [...PAINTS.slice(1), PAINTS[0]]) {
      tent.triggerEvent(paintEvent(paint));
      await wait(1);
      if (
        tent.getComponent("minecraft:variant")?.value !== PAINT_VARIANT[paint]
      )
        wrong.push(paint);
    }
    const fixed = contract(tent, { shell: "flat", ladder: false });
    await send(TEST_ROOF_TENT_HIT_EVENT, tent.id, 2);
    const afterOne = tent.isValid && returned(a) === 0;
    await send(TEST_ROOF_TENT_HIT_EVENT, tent.id, 2);
    const afterTwo = tent.isValid && returned(a) === 0;
    await send(TEST_ROOF_TENT_HIT_EVENT, tent.id, 2);
    const gone = !tent.isValid && tents(a).length === 0;
    const items = returned(a);
    return {
      pass:
        valid &&
        fixed &&
        wrong.length === 0 &&
        afterOne &&
        afterTwo &&
        gone &&
        items === 1,
      detail: `contract=${valid} fixed=${fixed} wrongPaints=${wrong} afterOne=${afterOne} afterTwo=${afterTwo} gone=${gone} items=${items}`,
    };
  } finally {
    clean(a);
  }
}

export function roofTentCourse(a: Arena, onStep: StepSink): Promise<Outcome> {
  return runCourse(
    [
      { name: "suv_moves", run: () => hosted(a, false) },
      { name: "camper_removal_ejects", run: () => hosted(a, true) },
      { name: "ground_paint_fold", run: () => ground(a) },
    ],
    { stopOnFail: false, onStep },
  );
}
