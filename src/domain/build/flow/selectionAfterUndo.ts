import { sameBox } from "../box";
import type { UndoEntry } from "../history/history";
import { inDimension, type Selection, withBox } from "../selection";
import type { BuildFlow } from "./state";
import type { Taps } from "./taps";

export function selectionAfterUndo(
  entry: UndoEntry,
  flow: BuildFlow,
  confirmedBox: Selection | undefined,
  clipboardPresent: boolean,
):
  | { aimPaste: true }
  | { restore: { selection: Selection; taps: Taps } }
  | undefined {
  if (entry.kind === "snapshot" && entry.snapshot.paste) {
    if (
      clipboardPresent &&
      (flow.kind === "pasteAim" ||
        (flow.kind === "selected" &&
          inDimension(flow.selection, entry.snapshot.dimensionId) &&
          sameBox(flow.selection.box, entry.snapshot.box)))
    )
      return { aimPaste: true };
    return undefined;
  }

  const edit = entry.kind === "snapshot" ? entry.snapshot : entry.record;
  const { selection } = edit;
  if (!selection || (flow.kind !== "selected" && flow.kind !== "baseHeight"))
    return undefined;
  if (
    !inDimension(flow.selection, edit.dimensionId) ||
    !sameBox(flow.selection.box, selection.after)
  )
    return undefined;
  if (
    entry.kind === "cells" &&
    (flow.kind !== "selected" || flow.selection !== confirmedBox)
  )
    return undefined;

  return {
    restore: {
      selection: withBox(flow.selection, selection.before),
      taps: selection.beforeTaps,
    },
  };
}
