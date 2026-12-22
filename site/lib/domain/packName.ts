import { LIMITS, RESERVED_PACK_NAMES } from "./limits";
import { err, ok, type Result } from "./result";

export type PackName = string & { readonly __brand: "PackName" };
export type PackNameError =
  "empty" | "tooLong" | "invalidCharacters" | "reserved";

export function parsePackName(raw: string): Result<PackName, PackNameError> {
  if (raw.length === 0) return err("empty");
  if (raw.length > LIMITS.packNameMaxLength) return err("tooLong");
  if (!/^[a-z][a-z0-9_]*$/.test(raw)) return err("invalidCharacters");
  if (RESERVED_PACK_NAMES.some((name) => name === raw)) return err("reserved");
  return ok(raw as PackName);
}
