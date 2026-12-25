import { id } from "../../shared/identifiers";

const testId = (name: string): string => `yasu_ride_test:${name}`;

export const TEST_PARASOL_PLACE = /* @__PURE__ */ id("test_parasol_place");
export const TEST_PARASOL_HIT = /* @__PURE__ */ id("test_parasol_hit");
export const TEST_BEACH_CHAIR_PLACE = /* @__PURE__ */ id(
  "test_beach_chair_place",
);
export const TEST_BEACH_CHAIR_HIT = /* @__PURE__ */ id("test_beach_chair_hit");

export const TEST_BEACH_CHAIR_FORM = /* @__PURE__ */ id(
  "test_beach_chair_form",
);
export const TEST_FURNITURE_PLACE = /* @__PURE__ */ testId(
  "test_furniture_place",
);
export const TEST_FURNITURE_HIT = /* @__PURE__ */ testId("test_furniture_hit");
export const TEST_FURNITURE_TOP = /* @__PURE__ */ testId("test_furniture_top");
export const TEST_FURNITURE_BLOCK = /* @__PURE__ */ testId(
  "test_furniture_block",
);
export const TEST_TOILET = /* @__PURE__ */ testId("test_toilet");
export const TEST_WASHSTAND = /* @__PURE__ */ testId("test_washstand");
