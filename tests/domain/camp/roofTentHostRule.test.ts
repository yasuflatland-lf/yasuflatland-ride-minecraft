import * as fc from "fast-check";
import { expect, it } from "vitest";
import { hostVerdict } from "../../../src/domain/camp/roofTent/hostRule";

it("keeps unknown hosts and otherwise removes exactly removed, driven, or moving hosts", async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(
        "present" as const,
        "unknown" as const,
        "removed" as const,
      ),
      fc.boolean(),
      fc.boolean(),
      (presence, driverPresent, moving) => {
        expect(hostVerdict({ presence, driverPresent, moving })).toBe(
          presence === "unknown" ||
            (presence === "present" && !driverPresent && !moving)
            ? "keep"
            : "remove",
        );
      },
    ),
  );
});
