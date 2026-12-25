import { system } from "@minecraft/server";
import {
  CHAIR_KINDS,
  FIRE_PIT_TYPE,
} from "../../infrastructure/camp/identifiers";
import { TEST_GROUND_GEAR_PLACE } from "../../infrastructure/camp/testHooks/groundGear";
import { FURNITURE_IDS } from "../../infrastructure/resort/identifiers";
import { TEST_FURNITURE_PLACE } from "../../infrastructure/resort/testHooks/identifiers";
import { type Arena, wait } from "../arena";
import type { Outcome } from "../outcome";

export async function gearOverlapRefused(a: Arena): Promise<Outcome> {
  const first = a.at(110, a.gy - 1, 15);
  const second = { ...first, x: first.x + 3 };
  const control = { ...first, x: first.x + 6 };
  const sites = [first, second, control];
  const saved = sites.flatMap((at) =>
    [0, 1, 2].map((dy) => {
      const block = a.dim.getBlock({ ...at, y: at.y + dy });
      return { block, previous: block?.permutation, support: dy === 0 };
    }),
  );
  const low = CHAIR_KINDS.low_chair.typeId;
  const noga = CHAIR_KINDS.noga_chair.typeId;
  const dining = FURNITURE_IDS.dining_chair.entity;
  const near = (at: typeof first) =>
    a.dim
      .getEntities({
        location: { x: at.x + 0.5, y: at.y + 1, z: at.z + 0.5 },
        maxDistance: 1,
      })
      .filter((e) => [low, noga, dining, FIRE_PIT_TYPE].includes(e.typeId));
  const place = async (at: typeof first, kind: string) => {
    system.sendScriptEvent(
      kind === "dining_chair" ? TEST_FURNITURE_PLACE : TEST_GROUND_GEAR_PLACE,
      `${kind} ${at.x} ${at.y} ${at.z} 0`,
    );
    await wait(2);
  };
  try {
    for (const { block, support } of saved)
      block?.setType(support ? "minecraft:stone" : "minecraft:air");
    await place(first, "low_chair");
    const chair = near(first)[0];
    if (chair?.typeId !== low)
      return { pass: false, detail: "Low Chair was refused" };
    for (const kind of ["noga_chair", "fire_pit", "dining_chair"]) {
      await place(first, kind);
      const found = near(first);
      if (found.length !== 1 || found[0]?.id !== chair.id)
        return {
          pass: false,
          detail: `${kind} overlapped or replaced the Low Chair`,
        };
    }
    await place(second, "dining_chair");
    const seat = near(second)[0];
    if (seat?.typeId !== dining)
      return { pass: false, detail: "Dining Chair was refused" };
    await place(second, "low_chair");
    const found = near(second);
    if (found.length !== 1 || found[0]?.id !== seat.id)
      return {
        pass: false,
        detail: "Low Chair overlapped or replaced the Dining Chair",
      };
    // Prove the refusal-only hooks can place their gear on a free cell.
    for (const [kind, type] of [
      ["noga_chair", noga],
      ["fire_pit", FIRE_PIT_TYPE],
    ] as const) {
      await place(control, kind);
      const entity = near(control)[0];
      if (entity?.typeId !== type)
        return { pass: false, detail: `${kind} was refused on free ground` };
      entity.remove();
    }
    return { pass: true, detail: "Ground gear refused in both directions" };
  } finally {
    for (const entity of sites.flatMap(near)) entity.remove();
    await wait(2);
    for (const { block, previous } of saved)
      if (previous) block?.setPermutation(previous);
  }
}
