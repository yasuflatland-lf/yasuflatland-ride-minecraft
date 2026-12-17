import { expect, it } from "vitest";
import { owesToolbox } from "../../../src/domain/toolbox/grant";

it.each([
  ["survival", false, true],
  ["survival", true, false],
  ["adventure", false, true],
  ["adventure", true, false],
  ["creative", false, false],
  ["creative", true, false],
  ["spectator", false, false],
  ["spectator", true, false],
] as const)("owesToolbox(%s, %s) is %s", (mode, carried, expected) => {
  expect(owesToolbox(mode, carried)).toBe(expected);
});
