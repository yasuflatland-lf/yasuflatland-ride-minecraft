import { createHash } from "node:crypto";
import * as fc from "fast-check";
import { assert, expect, test } from "vitest";
import {
  PACK_UUID_NAMESPACE,
  packUuids,
  type Sha1,
  uuidV5,
} from "../../lib/domain/packIdentity";
import { parsePackName } from "../../lib/domain/packName";

const sha1: Sha1 = async (bytes) =>
  new Uint8Array(createHash("sha1").update(bytes).digest());

test("UUID version 5 matches the DNS namespace example", async () => {
  expect(
    await uuidV5(
      "6ba7b810-9dad-11d1-80b4-00c04fd430c8",
      "www.example.com",
      sha1,
    ),
  ).toBe("2ed6657d-e927-568b-95e1-2665a8aea6a2");
});

test("house_pack has fixed UUIDs for its header and modules", async () => {
  const pack = parsePackName("house_pack");
  assert(pack.ok);
  expect(PACK_UUID_NAMESPACE).toBe("1f20d78d-3835-473e-8b42-32be172ea9fd");
  expect(await packUuids(pack.value, sha1)).toEqual({
    header: "7c97c0f9-f2df-5985-a828-43ffe63ab152",
    data: "982ffa54-fe1f-56fe-b7bb-bd8ebd283a2f",
    script: "57ee7204-f194-5ab2-9f74-a98c3a9cb561",
  });
});

test("valid pack names yield three distinct, stable version-5 UUIDs", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.stringMatching(/^[a-z][a-z0-9_]{0,31}$/),
      async (raw) => {
        const pack = parsePackName(raw);
        fc.pre(pack.ok);
        assert(pack.ok);
        const uuids = await packUuids(pack.value, sha1);
        const values = Object.values(uuids);
        expect(new Set(values).size).toBe(3);
        for (const value of values) {
          expect(value).toMatch(
            /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
          );
        }
        expect(await packUuids(pack.value, sha1)).toEqual(uuids);
      },
    ),
  );
});
