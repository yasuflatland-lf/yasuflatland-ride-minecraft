import * as fc from "fast-check";
import { assert, expect, test } from "vitest";
import { RELEASE_RECEIVER_IDS } from "../../scripts/release-subscriptions.mjs";
import { ANNOUNCE, announceMessages } from "../../site/lib/domain/announcement";
import { LIMITS, RESERVED_PACK_NAMES } from "../../site/lib/domain/limits";
import { structureId } from "../../site/lib/domain/packLayout";
import { parsePackName } from "../../site/lib/domain/packName";
import { parseStructureName } from "../../site/lib/domain/structureName";
import {
  EMPTY_ANNOUNCED_NAMES,
  withAnnounced,
} from "../../src/domain/build/placer/announced";
import { parseStructureAnnouncement } from "../../src/domain/build/placer/announcement";
import { RESERVED_STRUCTURE_NAMESPACES } from "../../src/domain/build/placer/structureName";
import { BUILD_SPEC } from "../../src/domain/build/spec";
import {
  LIST_STRUCTURES_EVENT,
  STRUCTURES_EVENT,
} from "../../src/infrastructure/build/identifiers";

const packName = fc
  .stringMatching(
    new RegExp(`^[a-z][a-z0-9_]{0,${LIMITS.packNameMaxLength - 1}}$`),
    { size: "max" },
  )
  .filter((raw) => parsePackName(raw).ok);
const structureName = fc.stringMatching(
  new RegExp(`^[a-z0-9_-]{1,${LIMITS.structureNameMaxLength}}$`),
  { size: "max" },
);
const structureNames = fc.uniqueArray(structureName, {
  minLength: 1,
  maxLength: LIMITS.maxStructures,
  size: "max",
});

function identifiers(rawPack: string, rawNames: string[]) {
  const pack = parsePackName(rawPack);
  assert(pack.ok);
  return rawNames.map((raw) => {
    const name = parseStructureName(raw);
    assert(name.ok);
    return structureId(pack.value, name.value);
  });
}

const longestPack = "a".repeat(LIMITS.packNameMaxLength);
const longestNames = Array.from({ length: LIMITS.maxStructures }, (_, index) =>
  String(index).padStart(LIMITS.structureNameMaxLength, "b"),
);
Object.defineProperty(longestNames, fc.toStringMethod, {
  value: () =>
    `[indices 0 through ${longestNames.length - 1} left-padded with "b" to ${LIMITS.structureNameMaxLength} characters]`,
});

test("the receiver stores every announced identifier in order without dropping any", async () => {
  await fc.assert(
    fc.property(packName, structureNames, (pack, names) => {
      const ids = identifiers(pack, names);
      let state = EMPTY_ANNOUNCED_NAMES;
      for (const message of announceMessages(ids)) {
        expect(message.length).toBeLessThanOrEqual(
          LIMITS.announceMessageMaxLength,
        );
        const parsed = parseStructureAnnouncement(message);
        assert(parsed !== undefined);
        const result = withAnnounced(state, parsed);
        expect(result.dropped).toBe(false);
        state = result.state;
      }
      expect(state).toEqual(ids);
    }),
    // Shrinking a full pack of maximum-length names can take minutes.
    { examples: [[longestPack, longestNames]], endOnFailure: true },
  );
});

test("the receiver rejects a maker message with any other integer version", async () => {
  const otherVersion = fc.integer().filter((v) => v !== ANNOUNCE.version);
  await fc.assert(
    fc.property(packName, structureName, otherVersion, (pack, name, v) => {
      const [message] = announceMessages(identifiers(pack, [name]));
      assert(message !== undefined);
      const changed = { ...JSON.parse(message), v };
      expect(
        parseStructureAnnouncement(JSON.stringify(changed)),
      ).toBeUndefined();
    }),
    {
      examples: [
        ["a", "b", 0],
        ["a", "b", 2],
      ],
    },
  );
});

test("the maker and the release receiver agree on the script events", () => {
  expect(ANNOUNCE.structuresEventId).toBe(STRUCTURES_EVENT);
  expect(ANNOUNCE.listRequestEventId).toBe(LIST_STRUCTURES_EVENT);
  expect(RELEASE_RECEIVER_IDS).toContain(STRUCTURES_EVENT);
});

test("a full pack fits the placer's name, list and memory limits", () => {
  const maxIdLength =
    LIMITS.packNameMaxLength + 1 + LIMITS.structureNameMaxLength;
  expect(maxIdLength).toBeLessThanOrEqual(BUILD_SPEC.placerNameMaxLength);
  expect(LIMITS.maxStructures).toBeLessThanOrEqual(
    BUILD_SPEC.placerAnnouncedListLimit,
  );
  expect(LIMITS.maxStructures).toBeLessThanOrEqual(
    BUILD_SPEC.placerAnnouncedMemoryLimit,
  );
});

test("the maker reserves every namespace the placer excludes", () => {
  for (const namespace of RESERVED_STRUCTURE_NAMESPACES) {
    expect(RESERVED_PACK_NAMES).toContain(namespace);
  }
});

test("100 identifiers of 97 characters produce six messages", () => {
  const ids = identifiers(longestPack, longestNames);
  expect(ids).toHaveLength(100);
  for (const id of ids) expect(id).toHaveLength(97);
  expect(announceMessages(ids)).toHaveLength(6);
});
