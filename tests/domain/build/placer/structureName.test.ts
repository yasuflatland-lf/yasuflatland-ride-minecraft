import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  borrowableStructureName,
  parseStructureName,
  RESERVED_STRUCTURE_NAMESPACES,
} from "../../../../src/domain/build/placer/structureName";
import { BUILD_NAMESPACE } from "../../../../src/infrastructure/build/identifiers";
import { NAMESPACE } from "../../../../src/infrastructure/shared/identifiers";

const rawName = fc.oneof(
  fc.string({ maxLength: 150, size: "max" }),
  fc.constantFrom("", "   ", "x".repeat(128), "x".repeat(129)),
  fc.string().map((name) => `  ${name}  `),
);

it("accepts exactly the trimmed names of 1 to 128 characters", () => {
  fc.assert(
    fc.property(rawName, (raw) => {
      const trimmed = raw.trim();
      const valid = trimmed.length >= 1 && trimmed.length <= 128;
      expect(parseStructureName(raw)).toBe(valid ? trimmed : undefined);
    }),
  );
});

it("parses a structure name idempotently", () => {
  fc.assert(
    fc.property(rawName, (raw) => {
      const name = parseStructureName(raw);
      if (name !== undefined) expect(parseStructureName(name)).toBe(name);
    }),
  );
});

it("allows lookup exactly for valid names outside the reserved namespaces", () => {
  const prefix = fc.constantFrom(
    "",
    "yasu_build:",
    "yasu_ride:",
    "yasu_ride_test:",
  );
  fc.assert(
    fc.property(prefix, rawName, (namespace, suffix) => {
      const raw = ` ${namespace}${suffix} `;
      const name = parseStructureName(raw);
      const reserved =
        raw.trim().startsWith("yasu_build:") ||
        raw.trim().startsWith("yasu_ride:");
      expect(borrowableStructureName(raw)).toBe(reserved ? undefined : name);
    }),
  );
});

it("reserves the build and ride namespaces", () => {
  expect(RESERVED_STRUCTURE_NAMESPACES).toEqual([BUILD_NAMESPACE, NAMESPACE]);
});
