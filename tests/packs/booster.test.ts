import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("localizes booster messages", () => {
  for (const locale of ["en_US", "ja_JP"]) {
    const lang = readFileSync(
      `packs/yasu_ride_rp/texts/${locale}.lang`,
      "utf8",
    );
    for (const key of [
      "yasu_ride.message.boost_on",
      "yasu_ride.message.boost_off",
      "yasu_ride.message.boost_unavailable",
    ]) {
      expect(lang).toMatch(
        new RegExp(`^${key.replaceAll(".", "\\.")}=.+$`, "m"),
      );
    }
  }
});
