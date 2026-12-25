import * as fc from "fast-check";
import { expect, it } from "vitest";
import {
  BUILD_NAMESPACE,
  BUILD_UNDO_TYPE,
  buildItemRole,
  LIST_STRUCTURES_EVENT,
  PASTE_PLACE_TYPE,
  PASTE_ROTATE_TYPE,
  SELECTION_WAND_TYPE,
  SPAWN_GLASS_TYPE,
  STRUCTURES_EVENT,
} from "../../../src/infrastructure/build/identifiers";
import {
  TEST_EDIT_EVENT,
  TEST_MODE_EVENT,
  TEST_RESULT_EVENT,
  TEST_TAP_EVENT,
} from "../../../src/infrastructure/build/testHooks/identifiers";

it("defines items and test events in the build namespace", () => {
  expect(
    [
      BUILD_UNDO_TYPE,
      PASTE_PLACE_TYPE,
      PASTE_ROTATE_TYPE,
      SELECTION_WAND_TYPE,
      SPAWN_GLASS_TYPE,
      TEST_TAP_EVENT,
      TEST_MODE_EVENT,
      TEST_EDIT_EVENT,
      TEST_RESULT_EVENT,
    ].every((id) => id.startsWith(`${BUILD_NAMESPACE}:`)),
  ).toBe(true);
});

it("uses the structure pack announcement and request ids", () => {
  expect(STRUCTURES_EVENT).toBe("yasu_build:structures");
  expect(LIST_STRUCTURES_EVENT).toBe("yasu_build:list_structures");
});

it.each([
  ["yasu_build:structure_placer", "placer"],
  ["yasu_build:selection_wand", "wand"],
  ["yasu_build:paste_rotate", "pasteRotate"],
  ["yasu_build:paste_place", "pastePlace"],
  ["yasu_build:build_undo", "undo"],
  ["yasu_build:spawn_glass", undefined],
  ["minecraft:stick", undefined],
  [undefined, undefined],
] as const)("classifies build item %s as %s", (typeId, role) => {
  expect(buildItemRole(typeId)).toBe(role);
});

it("does not classify unrelated item ids as build items", async () => {
  await fc.assert(
    fc.property(
      fc
        .string()
        .filter(
          (typeId) =>
            ![
              "yasu_build:selection_wand",
              "yasu_build:paste_rotate",
              "yasu_build:paste_place",
              "yasu_build:build_undo",
            ].includes(typeId),
        ),
      (typeId) => {
        expect(buildItemRole(typeId)).toBeUndefined();
      },
    ),
  );
});
