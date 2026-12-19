import { globSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { expect, it } from "vitest";
import { NAV_DESTINATIONS } from "../../src/domain/vehicle/navigation/destinations";
import {
  navDestinationLabelKey,
  navLootTableFile,
} from "../../src/infrastructure/vehicle/bedrock/identifiers";

const bp = "packs/yasu_ride_bp";
const rp = "packs/yasu_ride_rp";
const tables = globSync("loot_tables/**/nav_*.json", { cwd: bp });
const destinationOf = (path: string) =>
  basename(path, ".json").slice("nav_".length);

it("ships exactly one loot table for each menu destination", () => {
  expect(NAV_DESTINATIONS).toHaveLength(10);
  expect([...new Set(tables)].sort()).toEqual(
    NAV_DESTINATIONS.map(navLootTableFile).sort(),
  );
});

it.each(["en_US", "ja_JP"])(
  "localizes nav labels and messages in %s",
  (locale) => {
    const lang = readFileSync(`${rp}/texts/${locale}.lang`, "utf8");
    for (const key of [
      "yasu_ride.nav.title",
      "yasu_ride.message.nav_riding_only",
      "yasu_ride.message.nav_overworld_only",
      "yasu_ride.message.nav_creating",
      "yasu_ride.message.nav_nothing_found",
      "yasu_ride.message.nav_open_touch",
      "yasu_ride.message.nav_open_mouse",
      "yasu_ride.message.nav_open_other",
      ...NAV_DESTINATIONS.map(navDestinationLabelKey),
    ]) {
      expect(lang).toMatch(
        new RegExp(`^${key.replaceAll(".", "\\.")}=.+$`, "m"),
      );
    }
  },
);

for (const path of tables) {
  it(`ships an explorer map at ${path}`, () => {
    expect(path).toMatch(/^loot_tables\/yasu_ride\/nav_[a-z0-9_]+\.json$/);
    expect(`yasu_ride_bp/${path}`.length).toBeLessThanOrEqual(80);
    const table = JSON.parse(readFileSync(`${bp}/${path}`, "utf8"));
    expect(table.pools).toEqual([
      {
        rolls: 1,
        entries: [
          {
            type: "item",
            name: "minecraft:map",
            functions: [
              {
                function: "exploration_map",
                destination: destinationOf(path),
              },
            ],
          },
        ],
      },
    ]);
  });
}
