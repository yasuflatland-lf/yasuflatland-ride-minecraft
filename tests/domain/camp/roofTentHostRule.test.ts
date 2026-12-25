import { expect, it } from "vitest";
import { hostVerdict } from "../../../src/domain/camp/roofTent/hostRule";

it.each(["unknown", "removed", "present"] as const)(
  "removes only confirmed missing or moving hosts for presence %s",
  (presence) => {
    for (const moving of [false, true]) {
      const remove =
        presence === "removed" || (presence === "present" && moving);
      expect(hostVerdict({ presence, moving })).toBe(
        remove ? "remove" : "keep",
      );
    }
  },
);
