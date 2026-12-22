import * as fc from "fast-check";
import { assert, expect, test } from "vitest";
import { structureId, structurePath } from "../../lib/domain/packLayout";
import { parsePackName } from "../../lib/domain/packName";
import { parseStructureName } from "../../lib/domain/structureName";

test("uses the namespace folder layout", () => {
  const pack = parsePackName("house_pack");
  const name = parseStructureName("sunny-poolside-modern-home");
  assert(pack.ok && name.ok);
  expect(structureId(pack.value, name.value)).toBe(
    "house_pack:sunny-poolside-modern-home",
  );
  expect(structurePath(pack.value, name.value)).toBe(
    "structures/house_pack/sunny-poolside-modern-home.mcstructure",
  );
});

test("identifiers and paths preserve valid pack and structure names", async () => {
  await fc.assert(
    fc.property(
      fc.stringMatching(/^[a-z][a-z0-9_]{0,31}$/, { size: "max" }),
      fc.stringMatching(/^[a-z0-9_-]{1,64}$/, { size: "max" }),
      (rawPack, rawName) => {
        const pack = parsePackName(rawPack);
        const name = parseStructureName(rawName);
        fc.pre(pack.ok && name.ok);
        const id = structureId(pack.value, name.value);
        const path = structurePath(pack.value, name.value);
        expect(id.split(":")).toEqual([rawPack, rawName]);
        expect(id.length).toBeLessThanOrEqual(97);
        expect(path.split("/")).toEqual([
          "structures",
          rawPack,
          `${rawName}.mcstructure`,
        ]);
        expect(path.endsWith(".mcstructure")).toBe(true);
      },
    ),
    { examples: [["a".repeat(32), "a".repeat(64)]] },
  );
});
