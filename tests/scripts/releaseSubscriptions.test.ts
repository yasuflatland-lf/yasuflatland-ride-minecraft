import { expect, it } from "vitest";
import {
  checkReleaseSubscriptions,
  RELEASE_RECEIVER_IDS,
} from "../../scripts/release-subscriptions.mjs";

const driving = ["yasu_ride:test_input"];
const both = ["yasu_ride:test_input", "yasu_build:structures"];

it("permits only structure announcements by default", () => {
  expect(RELEASE_RECEIVER_IDS).toEqual(["yasu_build:structures"]);
  expect(() => checkReleaseSubscriptions(structures)).not.toThrow();
});

it("rejects driving input alongside structure announcements by default", () => {
  expect(() => checkReleaseSubscriptions(structures + input)).toThrow(
    /yasu_ride:test_input/,
  );
});

const subscription = (body: string) => `
  system.afterEvents.scriptEventReceive.subscribe((event) => {
    ${body}
  });
`;

const receiver = (id: string) =>
  subscription(`if (event.id !== "${id}") return;`);

const input = receiver("yasu_ride:test_input");

it("accepts driving input when explicitly permitted", () => {
  expect(() => checkReleaseSubscriptions(input, driving)).not.toThrow();
});

it.each([
  'if (event.id !== "yasu_ride:test_input") { log(); }',
  'if (event.id !== "yasu_ride:test_input" && event.sourceType !== "Server") return;',
  'if (event.id === "yasu_ride:test_input") return;',
  'if (other.id !== "yasu_ride:test_input") return;',
  'if (event.message !== "yasu_ride:test_input") return;',
  'log(); if (event.id !== "yasu_ride:test_input") return;',
])("rejects a callback starting with %s", (body) => {
  const source = subscription(`${body} go();`);
  expect(() => checkReleaseSubscriptions(source, driving)).toThrow(
    /not guarded for a permitted id/,
  );
});

it.each([
  'event.id !== "yasu_ride:test_input" || event.sourceType !== "Server"',
  'event.sourceType !== "Server" || event.id !== "yasu_ride:test_input"',
])("accepts the guard condition %s", (condition) => {
  const source = subscription(`if (${condition}) return;`);
  expect(() => checkReleaseSubscriptions(source, driving)).not.toThrow();
});

it("rejects the edit receiver by default", () => {
  expect(() =>
    checkReleaseSubscriptions(input + receiver("yasu_ride:test_edit")),
  ).toThrow(/test_edit \(byte \d+\)/);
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
  ).toThrow(/not guarded for a permitted id/);
});

it("rejects a second subscription even when it uses the permitted id", () => {
  expect(() => checkReleaseSubscriptions(input.repeat(2), driving)).toThrow(
    /found 2.*duplicate: yasu_ride:test_input/,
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
    /no guarded receiver for: yasu_build:structures/,
  );
});

it("identifies a third receiver", () => {
  const source = input + structures + receiver("yasu_ride:test_edit");
  expect(() => checkReleaseSubscriptions(source, both)).toThrow(/test_edit/);
});

it("rejects duplicate ids even when the count matches", () => {
  expect(() => checkReleaseSubscriptions(input + input, both)).toThrow(
    /duplicate: yasu_ride:test_input/,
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

it("resolves an id built by a two-parameter expression-bodied arrow", () => {
  const source = `
    const id = (ns, name) => ${idExpression};
    ${subscription('if (event.id !== id("yasu_ride", "test_input")) return;')}
  `;
  expect(() => checkReleaseSubscriptions(source, driving)).not.toThrow();
});

it("rejects an id built by a block-bodied arrow", () => {
  const source = input + builtReceiver(`{ return ${idExpression}; }`);
  expect(() => checkReleaseSubscriptions(source, both)).toThrow(/EVENT/);
});
