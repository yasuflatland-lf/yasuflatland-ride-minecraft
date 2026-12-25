import type { BlockState } from "../../src/domain/build/blockState";
import { AIR } from "../../src/domain/build/blockState";
import { type CellBox, cellBox, cellsOf } from "../../src/domain/build/box";
import {
  type Clipboard,
  clipboardOf,
} from "../../src/domain/build/clipboard/clipboard";
import { selectionOf } from "../../src/domain/build/selection";
import type { BuildSession } from "../../src/domain/build/session";
import { type Cell, cellOf } from "../../src/domain/shared/cells";
import { asDimensionId, asPlayerId } from "../../src/domain/shared/ids";
import { FakeWorld } from "../application/build/fakes";
import { FakeStructureStore } from "../application/build/fakes/structureStore";
import {
  holdClipboard as copyToClipboard,
  selectBetween,
} from "./buildSession";

const COPY_DIMENSION = asDimensionId("minecraft:overworld");
const ORIGIN = cellOf({ x: 0, y: 0, z: 0 });

export function holdClipboard(
  session: BuildSession,
  clipboard: Clipboard,
): void {
  const confirmed = session.confirmedBox;
  const flow = session.flow;
  copyToClipboard(
    session,
    confirmed ??
      selectionOf(COPY_DIMENSION, cellBox(ORIGIN, ORIGIN), clipboard.material),
    clipboard,
  );
  if (confirmed) session.confirmBox(confirmed);
  else session.clearSelection();
  if (flow.kind === "pasteAim") session.resumePasteAim();
  if (flow.kind === "selected")
    selectBetween(session, {
      ...flow.taps,
      dimensionId: flow.start.dimensionId,
      material: flow.start.material,
    });
}

export function structureClipboard(
  box: CellBox,
  read: (cell: Cell) => BlockState | undefined = () => AIR,
  store = new FakeStructureStore(),
): Clipboard {
  const source = new FakeWorld();
  for (const cell of cellsOf(box)) source.put(cell, read(cell) ?? AIR);
  const handle = store.captureFrom(
    source,
    COPY_DIMENSION,
    box,
    asPlayerId("clipboard"),
  );
  if (handle === "tooLarge" || handle === "unreadable") throw new Error(handle);
  return clipboardOf({
    selection: selectionOf(COPY_DIMENSION, box, read(box.min) ?? AIR),
    facing: "east",
    handle,
  });
}
