import { expect, it } from "vitest";
import {
  checkReleaseSubscriptions,
  RELEASE_RECEIVER_IDS,
} from "../../scripts/release-subscriptions.mjs";

const driving = ["yasu_ride:test_input"];
const both = ["yasu_ride:test_input", "yasu_build:structures"];

it("requires driving input and structure announcements by default", () => {
  expect(RELEASE_RECEIVER_IDS).toEqual(both);
  expect(() => checkReleaseSubscriptions(input)).toThrow(
    /yasu_build:structures/,
  );
});

const receiver = (id: string) => `
  system.afterEvents.scriptEventReceive.subscribe((event) => {
    if (event.id !== "${id}") return;
  });
`;

const input = receiver("yasu_ride:test_input");

it("accepts the driving-input receiver", () => {
  expect(() => checkReleaseSubscriptions(input, driving)).not.toThrow();
});

it("rejects an extra receiver and identifies it", () => {
  expect(() =>
    checkReleaseSubscriptions(input + receiver("yasu_ride:test_edit"), driving),
  ).toThrow(/test_edit/);
});

it("rejects a bundle without a receiver", () => {
  expect(() => checkReleaseSubscriptions("", driving)).toThrow(/0/);
});

it("rejects the wrong receiver id", () => {
  expect(() =>
    checkReleaseSubscriptions(receiver("yasu_ride:test_edit"), driving),
  ).toThrow(/test_edit/);
});

it("rejects an unguarded receiver even when the id occurs elsewhere", () => {
  expect(() =>
    checkReleaseSubscriptions(
      '"yasu_ride:test_input"; system.afterEvents.scriptEventReceive.subscribe(() => {});',
      driving,
    ),
  ).toThrow();
});

it("rejects a second subscription even when it uses the permitted id", () => {
  expect(() => checkReleaseSubscriptions(input.repeat(2), driving)).toThrow(
    /2/,
  );
});

it("finds subscriptions using bracket notation", () => {
  const extra = `system.afterEvents["scriptEventReceive"]["subscribe"](() => {});`;
  expect(() => checkReleaseSubscriptions(input + extra, driving)).toThrow(/2/);
});

const structures = receiver("yasu_build:structures");

it("accepts one receiver per permitted id in either order", () => {
  expect(() =>
    checkReleaseSubscriptions(input + structures, both),
  ).not.toThrow();
  expect(() =>
    checkReleaseSubscriptions(structures + input, both),
  ).not.toThrow();
});

it("names the missing receiver", () => {
  expect(() => checkReleaseSubscriptions(input, both)).toThrow(
    /yasu_build:structures/,
  );
});

it("identifies a third receiver", () => {
  const source = input + structures + receiver("yasu_ride:test_edit");
  expect(() => checkReleaseSubscriptions(source, both)).toThrow(/test_edit/);
});

it("rejects duplicate ids even when the count matches", () => {
  expect(() => checkReleaseSubscriptions(input + input, both)).toThrow(
    /yasu_ride:test_input/,
  );
});

const idExpression = `\`\${ns}:\${name}\``;
const builtReceiver = (body: string) => `
  const ns = "yasu_build";
  const buildId = (name) => ${body};
  const EVENT = buildId("structures");
  system.afterEvents.scriptEventReceive.subscribe((event) => {
    if (event.id !== EVENT) return;
  });
`;

it("resolves an id built by an expression-bodied arrow", () => {
  const source = input + builtReceiver(idExpression);
  expect(() => checkReleaseSubscriptions(source, both)).not.toThrow();
});

it("rejects an id built by a block-bodied arrow", () => {
  const source = input + builtReceiver(`{ return ${idExpression}; }`);
  expect(() => checkReleaseSubscriptions(source, both)).toThrow(/EVENT/);
});
