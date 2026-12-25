import type { Brand } from "../shared/ids";
import { WARP_SPEC } from "./spec";

export type WarpName = Brand<string, "WarpName">;

// Avoid a script-wide syntax error on Bedrock runtimes without property escapes.
// names.test.ts checks these Unicode 17 ranges against Node over all code points.
const controlsAndFormat = new RegExp(
  "[" +
    String.raw`\u0000-\u001f\u007f-\u009f\u00ad\u0600-\u0605\u061c\u06dd\u070f` +
    String.raw`\u0890-\u0891\u08e2\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064` +
    String.raw`\u2066-\u206f\ufeff\ufff9-\ufffb\u{110bd}\u{110cd}` +
    String.raw`\u{13430}-\u{1343f}\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}` +
    String.raw`\u{e0001}\u{e0020}-\u{e007f}` +
    "]",
  "gu",
);
const emoji = new RegExp(
  "[" +
    String.raw`\u00a9\u00ae\u203c\u2049\u20e3\u2122\u2139\u2194-\u2199` +
    String.raw`\u21a9-\u21aa\u231a-\u231b\u2328\u23cf\u23e9-\u23f3\u23f8-\u23fa` +
    String.raw`\u24c2\u25aa-\u25ab\u25b6\u25c0\u25fb-\u25fe\u2600-\u2604\u260e` +
    String.raw`\u2611\u2614-\u2615\u2618\u261d\u2620\u2622-\u2623\u2626\u262a` +
    String.raw`\u262e-\u262f\u2638-\u263a\u2640\u2642\u2648-\u2653\u265f-\u2660` +
    String.raw`\u2663\u2665-\u2666\u2668\u267b\u267e-\u267f\u2692-\u2697\u2699` +
    String.raw`\u269b-\u269c\u26a0-\u26a1\u26a7\u26aa-\u26ab\u26b0-\u26b1` +
    String.raw`\u26bd-\u26be\u26c4-\u26c5\u26c8\u26ce-\u26cf\u26d1\u26d3-\u26d4` +
    String.raw`\u26e9-\u26ea\u26f0-\u26f5\u26f7-\u26fa\u26fd\u2702\u2705` +
    String.raw`\u2708-\u270d\u270f\u2712\u2714\u2716\u271d\u2721\u2728` +
    String.raw`\u2733-\u2734\u2744\u2747\u274c\u274e\u2753-\u2755\u2757` +
    String.raw`\u2763-\u2764\u2795-\u2797\u27a1\u27b0\u27bf\u2934-\u2935` +
    String.raw`\u2b05-\u2b07\u2b1b-\u2b1c\u2b50\u2b55\u3030\u303d\u3297\u3299` +
    String.raw`\ufe0e-\ufe0f\u{1f004}\u{1f02c}-\u{1f02f}\u{1f094}-\u{1f09f}` +
    String.raw`\u{1f0af}-\u{1f0b0}\u{1f0c0}\u{1f0cf}-\u{1f0d0}` +
    String.raw`\u{1f0f6}-\u{1f0ff}\u{1f170}-\u{1f171}\u{1f17e}-\u{1f17f}` +
    String.raw`\u{1f18e}\u{1f191}-\u{1f19a}\u{1f1ae}-\u{1f1ff}` +
    String.raw`\u{1f201}-\u{1f20f}\u{1f21a}\u{1f22f}\u{1f232}-\u{1f23a}` +
    String.raw`\u{1f23c}-\u{1f23f}\u{1f249}-\u{1f25f}\u{1f266}-\u{1f321}` +
    String.raw`\u{1f324}-\u{1f393}\u{1f396}-\u{1f397}\u{1f399}-\u{1f39b}` +
    String.raw`\u{1f39e}-\u{1f3f0}\u{1f3f3}-\u{1f3f5}\u{1f3f7}-\u{1f4fd}` +
    String.raw`\u{1f4ff}-\u{1f53d}\u{1f549}-\u{1f54e}\u{1f550}-\u{1f567}` +
    String.raw`\u{1f56f}-\u{1f570}\u{1f573}-\u{1f57a}\u{1f587}` +
    String.raw`\u{1f58a}-\u{1f58d}\u{1f590}\u{1f595}-\u{1f596}` +
    String.raw`\u{1f5a4}-\u{1f5a5}\u{1f5a8}\u{1f5b1}-\u{1f5b2}\u{1f5bc}` +
    String.raw`\u{1f5c2}-\u{1f5c4}\u{1f5d1}-\u{1f5d3}\u{1f5dc}-\u{1f5de}` +
    String.raw`\u{1f5e1}\u{1f5e3}\u{1f5e8}\u{1f5ef}\u{1f5f3}\u{1f5fa}-\u{1f64f}` +
    String.raw`\u{1f680}-\u{1f6c5}\u{1f6cb}-\u{1f6d2}\u{1f6d5}-\u{1f6e5}` +
    String.raw`\u{1f6e9}\u{1f6eb}-\u{1f6f0}\u{1f6f3}-\u{1f6ff}` +
    String.raw`\u{1f7da}-\u{1f7ff}\u{1f80c}-\u{1f80f}\u{1f848}-\u{1f84f}` +
    String.raw`\u{1f85a}-\u{1f85f}\u{1f888}-\u{1f88f}\u{1f8ae}-\u{1f8af}` +
    String.raw`\u{1f8bc}-\u{1f8bf}\u{1f8c2}-\u{1f8cf}\u{1f8d9}-\u{1f8ff}` +
    String.raw`\u{1f90c}-\u{1f93a}\u{1f93c}-\u{1f945}\u{1f947}-\u{1f9ff}` +
    String.raw`\u{1fa58}-\u{1fa5f}\u{1fa6e}-\u{1faff}\u{1fc00}-\u{1fffd}` +
    "]",
  "gu",
);

function clean(raw: string): string {
  return raw
    .replace(/§.?/gsu, "")
    .replace(/\s/gu, " ")
    .replace(controlsAndFormat, "")
    .replace(emoji, "")
    .replace(/ +/g, " ")
    .trim();
}

export function parseWarpName(raw: string): WarpName | undefined {
  return boundedName(clean(raw));
}

export function storedWarpName(raw: string): WarpName | undefined {
  return boundedName(raw);
}

function boundedName(raw: string): WarpName | undefined {
  const name = Array.from(raw.trim())
    .slice(0, WARP_SPEC.nameMaxLength)
    .join("")
    .trimEnd();
  return name ? (name as WarpName) : undefined;
}

export function defaultWarpName(taken: readonly WarpName[]): WarpName {
  const names = new Set(taken.map(warpNameKey));
  let n = 1;
  while (names.has(`warp ${n}`)) n++;
  return `Warp ${n}` as WarpName;
}

export function warpNameKey(name: WarpName): string {
  // Clean legacy names first so emoji cannot turn into text and removed characters cannot block composition.
  return clean(clean(name).normalize("NFKC")).toLowerCase();
}
