import { expect, it } from "vitest";
import { fakeDynamicProperties } from "./dynamicProperties";

it("accepts 32,767 bytes and preserves the value when one more byte is rejected", () => {
  const world = fakeDynamicProperties();
  const value = "a".repeat(32_767);
  world.setDynamicProperty("key", value);
  expect(world.getDynamicProperty("key")).toBe(value);
  expect(() => world.setDynamicProperty("key", `${value}a`)).toThrow(Error);
  expect(world.getDynamicProperty("key")).toBe(value);
});

it("counts UTF-8 bytes for three-byte characters", () => {
  const world = fakeDynamicProperties();
  const value = "\u0800".repeat(10_922);
  world.setDynamicProperty("key", value);
  expect(world.getDynamicProperty("key")).toBe(value);
  expect(() => world.setDynamicProperty("other", `${value}\u0800`)).toThrow(
    Error,
  );
  expect(world.getDynamicPropertyIds()).toEqual(["key"]);
});
