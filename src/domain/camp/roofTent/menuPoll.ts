import { ROOF_TENT_SPEC } from "../spec";

export type MenuResult = "answered" | "dismissed" | "busy" | "unavailable";

export interface MenuPoll {
  readonly polls: number;
  readonly attempts: number;
}

export const FIRST_MENU_POLL: MenuPoll = Object.freeze({
  polls: 0,
  attempts: 0,
});

export type MenuPollStep =
  | { readonly kind: "open"; readonly poll: MenuPoll }
  | { readonly kind: "wait"; readonly poll: MenuPoll }
  | { readonly kind: "finish"; readonly hint: boolean };

function bound(poll: MenuPoll): MenuPollStep {
  return poll.polls >= ROOF_TENT_SPEC.maxSeatingPolls ||
    poll.attempts >= ROOF_TENT_SPEC.maxMenuAttempts
    ? { kind: "finish", hint: true }
    : { kind: "wait", poll };
}

export function pollMenu(
  poll: MenuPoll,
  seated: boolean | undefined,
): MenuPollStep {
  const polls = poll.polls + 1;
  if (seated === true)
    return { kind: "open", poll: { polls, attempts: poll.attempts + 1 } };
  if (poll.attempts > 0) return { kind: "finish", hint: false };
  return bound({ polls, attempts: poll.attempts });
}

export function afterMenu(poll: MenuPoll, result: MenuResult): MenuPollStep {
  if (result === "busy") return bound(poll);
  return {
    kind: "finish",
    hint: result === "dismissed" || result === "unavailable",
  };
}

export function reopensOnItemUse(use: {
  seated: boolean | undefined;
  itemOpensOwnForm: boolean;
}): boolean {
  return use.seated === true && !use.itemOpensOwnForm;
}
