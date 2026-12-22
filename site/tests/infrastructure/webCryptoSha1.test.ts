import { createHash } from "node:crypto";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { webCryptoSha1 } from "../../lib/infrastructure/webCryptoSha1";

test("Web Crypto SHA-1 matches Node SHA-1 for arbitrary bytes", async () => {
  await fc.assert(
    fc.asyncProperty(fc.uint8Array(), async (bytes) => {
      const padded = new Uint8Array(bytes.length + 2);
      padded.set(bytes, 1);
      const input = padded.subarray(1, padded.length - 1);
      expect(await webCryptoSha1(input)).toEqual(
        new Uint8Array(createHash("sha1").update(bytes).digest()),
      );
    }),
  );
});
