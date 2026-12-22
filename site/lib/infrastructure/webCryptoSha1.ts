import type { Sha1 } from "../domain/packIdentity";

export const webCryptoSha1: Sha1 = async (bytes) =>
  new Uint8Array(await crypto.subtle.digest("SHA-1", new Uint8Array(bytes)));
