import { readdirSync, readFileSync } from "node:fs";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import { CHAIR_MENU_CHOICES } from "../../src/domain/resort/beachChair";
import { SLEEP_MESSAGES } from "../../src/domain/shared/sleep";
import { stockOf, TOOLBOX_GROUPS } from "../../src/domain/toolbox/stock";
import { HINTS } from "../../src/domain/vehicle/hints";
import { DECOR_MESSAGES } from "../../src/domain/vehicle/kinds/camper/decorMessages";
import { PARK_MESSAGES } from "../../src/domain/vehicle/kinds/camper/groundCheck";
import { NAV_DESTINATIONS } from "../../src/domain/vehicle/navigation/destinations";
import { NAV_GUIDES } from "../../src/domain/vehicle/navigation/navGuide";
import { RADAR_TARGETS } from "../../src/domain/vehicle/navigation/radarTargets";
import {
  BUILD_FORM,
  BUILD_MESSAGE,
  TOOLBOX_BUILD_ITEMS,
} from "../../src/infrastructure/build/identifiers";
import {
  CHAIR_KINDS,
  FLAP_BLOCKED_HINT,
  GAS_LANTERN_HITS_LEFT_HINT,
  PITCH_REFUSAL_MESSAGE,
  ROOF_TENT_SEATED_HINT,
  TENT_HITS_LEFT_HINT,
  TENT_OCCUPIED_HINT,
} from "../../src/infrastructure/camp/identifiers";
import {
  BEACH_CHAIR_TOP_REFUSAL_HINTS,
  DINING_TABLE_TOP_REFUSAL_HINTS,
} from "../../src/infrastructure/resort/identifiers";
import { messageKey } from "../../src/infrastructure/shared/identifiers";
import { itemEntry } from "../../src/infrastructure/toolbox/itemEntry";
import {
  hintKey,
  navDestinationLabelKey,
  TOOLBOX_EQUIPMENT_ITEMS,
  TOOLBOX_VEHICLE_ITEMS,
} from "../../src/infrastructure/vehicle/bedrock/identifiers";
import {
  WARP_BLOCK_MENU_ENTRY,
  WARP_BLOCK_TYPE,
  WARP_TOOL_TYPE,
} from "../../src/infrastructure/warp/identifiers";
import { WARP_MESSAGE } from "../../src/infrastructure/warp/messages";
import { defined } from "../support/defined";
import { readLang } from "../support/lang";

const texts = "packs/yasu_ride_rp/texts";
const languages: string[] = JSON.parse(
  readFileSync(`${texts}/languages.json`, "utf8"),
);
const locales = new Map(
  languages.map((locale) => [locale, readLang(`${texts}/${locale}.lang`)]),
);
const english = defined(locales.get("en_US"), "en_US in languages.json");

function placeholdersOf(value: string): string[] {
  return (value.match(/%[s1-9]/g) ?? []).sort();
}

function filesUnder(directory: string, extension: string) {
  return readdirSync(directory, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(extension))
    .map((file) => `${directory}/${file}`);
}

function interactLabels(): string[] {
  const labels = new Set<string>();
  for (const path of filesUnder("packs/yasu_ride_bp/entities", ".json")) {
    JSON.parse(readFileSync(path, "utf8"), (name, value) => {
      if (
        name === "interact_text" &&
        typeof value === "string" &&
        value.startsWith("action.interact.yasu_")
      ) {
        labels.add(value);
      }
      return value;
    });
  }
  return [...labels];
}

const points = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
const stock = stockOf({
  vehicles: TOOLBOX_VEHICLE_ITEMS,
  building: TOOLBOX_BUILD_ITEMS,
  warpTool: WARP_TOOL_TYPE,
  warpBlock: WARP_BLOCK_TYPE,
  equipment: TOOLBOX_EQUIPMENT_ITEMS,
});
const chairHints = Object.values(CHAIR_KINDS).map((chair) => chair.hitsHint);

const SCRIPT_KEYS: readonly {
  source: string;
  keys: readonly string[];
  exactPrefix?: string;
}[] = [
  {
    source: "WARP_MESSAGE",
    keys: Object.values(WARP_MESSAGE),
    exactPrefix: "yasu_build.warp.",
  },
  {
    source: "BUILD_MESSAGE",
    keys: Object.values(BUILD_MESSAGE),
    exactPrefix: "yasu_build.message.",
  },
  {
    source: "BUILD_FORM",
    keys: Object.values(BUILD_FORM),
    exactPrefix: "yasu_build.form.",
  },
  {
    source: "navigation",
    keys: [
      "yasu_ride.nav.title",
      "yasu_ride.message.nav_riding_only",
      "yasu_ride.message.nav_overworld_only",
      "yasu_ride.message.nav_creating",
      "yasu_ride.message.nav_nothing_found",
      ...Object.values(NAV_GUIDES).map(messageKey),
      ...NAV_DESTINATIONS.map(navDestinationLabelKey),
    ],
  },
  {
    source: "radar",
    keys: [
      "yasu_ride.radar.report",
      ...RADAR_TARGETS.map(({ place }) => `yasu_ride.radar.place.${place}`),
      ...points.map((point) => `yasu_ride.radar.dir.${point}`),
    ],
  },
  {
    source: "toolbox",
    keys: [
      ...TOOLBOX_GROUPS.map((group) => `yasu_ride.toolbox.${group}`),
      "yasu_ride.toolbox.take_all",
      "yasu_ride.toolbox.fleet_limits",
      "yasu_ride.toolbox.already_carried",
      "yasu_ride.toolbox.put_away",
      "yasu_ride.toolbox.put_away_count",
      "yasu_ride.toolbox.nothing_to_put_away",
      ...Object.values(stock)
        .flat()
        .map(
          (item) =>
            itemEntry(item.id, { [WARP_BLOCK_TYPE]: WARP_BLOCK_MENU_ENTRY })
              .textKey,
        ),
    ],
  },
  {
    source: "parking, sleep and decor",
    keys: [
      ...Object.values(PARK_MESSAGES),
      ...Object.values(SLEEP_MESSAGES),
      ...Object.values(DECOR_MESSAGES),
    ].map(messageKey),
  },
  { source: "vehicle hints", keys: Object.values(HINTS).map(hintKey) },
  {
    source: "booster",
    keys: [
      "yasu_ride.message.boost_on",
      "yasu_ride.message.boost_off",
      "yasu_ride.message.boost_unavailable",
    ],
  },
  {
    source: "camping gear",
    keys: [
      ...Object.values(PITCH_REFUSAL_MESSAGE),
      TENT_HITS_LEFT_HINT,
      TENT_OCCUPIED_HINT,
      FLAP_BLOCKED_HINT,
      ROOF_TENT_SEATED_HINT,
      GAS_LANTERN_HITS_LEFT_HINT,
      ...chairHints,
    ],
  },
  {
    source: "resort",
    keys: [
      "yasu_ride.beach_chair.blocked",
      "yasu_ride.beach_chair.hits_left",
      "yasu_ride.beach_chair.taken",
      "yasu_ride.beach_chair.occupied",
      "yasu_ride.beach_chair.folded",
      "yasu_ride.beach_chair.something_on_top",
      "yasu_ride.beach_chair.menu.title",
      ...CHAIR_MENU_CHOICES.map(
        (choice) => `yasu_ride.beach_chair.menu.${choice}`,
      ),
      "yasu_ride.furniture.blocked",
      "yasu_ride.furniture.hits_left",
      "yasu_ride.furniture.taken",
      "yasu_ride.furniture.occupied",
      "yasu_ride.furniture.something_on_top",
      ...Object.values(DINING_TABLE_TOP_REFUSAL_HINTS),
      ...Object.values(BEACH_CHAIR_TOP_REFUSAL_HINTS),
      "yasu_ride.toilet.occupied",
      "yasu_ride.toilet.flushing",
    ],
  },
  { source: "entity interact_text", keys: interactLabels() },
];

const ARGUMENTS: ReadonlyMap<string, readonly string[]> = new Map<
  string,
  readonly string[]
>([
  ["yasu_ride.radar.report", ["%1", "%2", "%3"]],
  [TENT_HITS_LEFT_HINT, ["%s"]],
  [PITCH_REFUSAL_MESSAGE.limit, ["%s"]],
  ...chairHints.map((key) => [key, ["%s"]] as const),
  ...Object.values(HINTS).map((name) => {
    const count = name.startsWith("bumper_") ? 2 : name === HINTS.paint ? 1 : 0;
    return [hintKey(name), Array<string>(count).fill("%s")] as const;
  }),
]);

const NOT_LANG_KEYS = new Set([
  "yasu_ride.flush",
  "yasu_ride.lounge",
  "yasu_ride.scooter_pose",
  "yasu_ride.toilet_flush",
  "yasu_ride.washstand_water",
]);

it("defines exactly the English keys with non-empty values in every locale", () => {
  const offenders: string[] = [];
  for (const [locale, entries] of locales) {
    for (const key of english.keys()) {
      if (!entries.has(key)) offenders.push(`${locale}: missing ${key}`);
    }
    for (const [key, value] of entries) {
      if (!english.has(key)) offenders.push(`${locale}: extra ${key}`);
      if (!value.trim()) offenders.push(`${locale}: empty ${key}`);
    }
  }
  expect(offenders).toEqual([]);
});

it("matches the paste and structure hints to their HUD arguments in every locale", () => {
  for (const entries of locales.values()) {
    for (const key of [BUILD_MESSAGE.pasteReady, BUILD_MESSAGE.pasteAimed])
      expect(placeholdersOf(defined(entries.get(key), key))).toEqual(
        Array(5).fill("%s"),
      );
    for (const key of [
      BUILD_MESSAGE.placeReading,
      BUILD_MESSAGE.placeShown,
      BUILD_MESSAGE.placeHidden,
    ])
      expect(placeholdersOf(defined(entries.get(key), key))).toEqual(
        Array(4).fill("%s"),
      );
  }
});

it("preserves the English format arguments in every locale", () => {
  const offenders: string[] = [];
  for (const [locale, entries] of locales) {
    for (const [key, value] of entries) {
      const reference = english.get(key);
      if (reference === undefined) continue;
      const expected = placeholdersOf(reference);
      const actual = placeholdersOf(value);
      if (actual.join() !== expected.join()) {
        offenders.push(
          `${locale}: ${key} expected [${expected}], found [${actual}]`,
        );
      }
    }
  }
  expect(offenders).toEqual([]);
});

it("defines the script keys and their required format arguments in English", () => {
  const offenders: string[] = [];
  for (const { source, keys, exactPrefix } of SCRIPT_KEYS) {
    for (const key of keys) {
      if (!english.has(key)) offenders.push(`${source}: missing ${key}`);
      if (exactPrefix && !key.startsWith(exactPrefix)) {
        offenders.push(`${source}: ${key} must start with ${exactPrefix}`);
      }
    }
    if (exactPrefix) {
      for (const key of english.keys()) {
        if (key.startsWith(exactPrefix) && !keys.includes(key)) {
          offenders.push(`${source}: extra ${key}`);
        }
      }
    }
  }
  for (const [key, expected] of ARGUMENTS) {
    const value = english.get(key);
    if (value === undefined) {
      offenders.push(`Missing ${key} for format argument check`);
      continue;
    }
    const actual = placeholdersOf(value);
    if (actual.join() !== expected.join()) {
      offenders.push(`${key} expected [${expected}], found [${actual}]`);
    }
  }
  expect(offenders).toEqual([]);
});

it("defines every literal message key used by production scripts", () => {
  const offenders: string[] = [];
  const literal = /"((?:yasu_ride|yasu_build|action\.interact)\.[a-z0-9_.]+)"/g;
  for (const directory of [
    "src/domain",
    "src/application",
    "src/infrastructure",
  ]) {
    for (const path of filesUnder(directory, ".ts")) {
      for (const match of readFileSync(path, "utf8").matchAll(literal)) {
        const key = match[1];
        if (key && !english.has(key) && !NOT_LANG_KEYS.has(key)) {
          offenders.push(`${path}: ${key}`);
        }
      }
    }
  }
  expect(offenders).toEqual([]);
});

it("uses the radar report format and uppercase compass points in every locale", () => {
  for (const [locale, entries] of locales) {
    expect(entries.get("yasu_ride.radar.report"), locale).toBe("%1 %2 m: %3");
    for (const point of points) {
      expect(entries.get(`yasu_ride.radar.dir.${point}`), locale).toBe(
        point.toUpperCase(),
      );
    }
  }
});

it("includes the Undo label in the undo hint in every locale", () => {
  for (const [locale, entries] of locales) {
    expect(entries.get(BUILD_MESSAGE.undoHint), locale).toContain(
      entries.get(BUILD_FORM.undo),
    );
  }
});

it("preserves every format token and its multiplicity in sorted order", () => {
  const token = fc.constantFrom(
    "%s",
    "%1",
    "%2",
    "%3",
    "%4",
    "%5",
    "%6",
    "%7",
    "%8",
    "%9",
  );
  const text = fc.string().filter((value) => !value.includes("%"));
  return fc.assert(
    fc.property(fc.array(fc.tuple(text, token)), text, (parts, tail) => {
      const value =
        parts.map(([prefix, token]) => prefix + token).join("") + tail;
      expect(placeholdersOf(value)).toEqual(
        parts.map(([, token]) => token).sort(),
      );
    }),
  );
});
