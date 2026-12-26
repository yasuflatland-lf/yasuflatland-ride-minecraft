import * as fc from "fast-check";
import { expect, it, vi } from "vitest";
import type { Ghosts } from "../../../src/application/build/ports/ghosts";
import { SyncGhosts } from "../../../src/application/build/syncGhosts";
import { boxFromSize } from "../../../src/domain/build/box";
import {
  borrowedClipboard,
  targetAt,
} from "../../../src/domain/build/clipboard/clipboard";
import type { GhostBlock } from "../../../src/domain/build/ghost/block";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import { cellOf } from "../../../src/domain/shared/cells";
import { cell } from "../../support/arbitraries";
import { structureClipboard } from "../../support/buildClipboard";
import { playerId } from "../../support/buildValues";
import { nether, overworld } from "./fakes";

const size = { x: 3, y: 2, z: 3 };
const clipboard = borrowedClipboard({
  name: structureHandle("pack:room"),
  size,
  front: "south",
  lift: 0,
});
const origin = cellOf({ x: 0, y: 0, z: 0 });
const blocks: readonly GhostBlock[] = [
  { cell: origin, shape: "cube", look: "white", side: "south" },
];
const target = targetAt(clipboard, boxFromSize(origin, size), 0);
const cmd = { playerId, dimensionId: overworld, clipboard, target };
function setup() {
  const show = vi.fn<Ghosts["show"]>(() => "spawning");
  const hide = vi.fn();
  const ghostsOf = vi.fn<() => readonly GhostBlock[] | "tooMany" | undefined>(
    () => blocks,
  );
  const sync = new SyncGhosts({ ghostsOf }, { show, hide });
  return { show, hide, ghostsOf, sync };
}

it("reuses equal placements and replaces them on turns, raises and moves", () => {
  fc.assert(
    fc.property(cell, (min) => {
      const { show, sync } = setup();
      const draw = (at: typeof min, turn: 0 | 1) => {
        expect(
          sync.execute({
            ...cmd,
            target: targetAt(clipboard, boxFromSize(at, size), turn),
          }),
        ).toBe("spawning");
        return show.mock.calls.at(-1)?.[1];
      };
      const initial = draw(min, 0);
      expect(initial?.blocks[0]?.cell).toEqual(min);
      expect(draw(min, 0)).toBe(initial);
      const turned = draw(min, 1);
      expect(turned).not.toBe(initial);
      expect(turned?.blocks[0]?.cell).toEqual({ ...min, x: min.x + 2 });
      const raised = draw(cellOf({ ...min, y: min.y + 1 }), 1);
      expect(raised).not.toBe(turned);
      expect(draw(cellOf({ ...min, y: min.y + 1, z: min.z + 1 }), 1)).not.toBe(
        raised,
      );
    }),
  );
});

it("invalidates placements for another dimension, handle or survey", () => {
  const { sync, show, ghostsOf } = setup();
  sync.execute(cmd);
  const moved = { ...cmd, dimensionId: nether };
  sync.execute(moved);
  const changed = {
    ...moved,
    clipboard: borrowedClipboard({
      name: structureHandle("pack:other"),
      size,
      front: "east",
      lift: 0,
    }),
  };
  sync.execute(changed);
  ghostsOf.mockReturnValue([...blocks]);
  sync.execute(changed);
  expect(new Set(show.mock.calls.map(([, placement]) => placement)).size).toBe(
    4,
  );
});

it.each([
  "missing target",
  "copy",
  "unfinished",
  "empty list",
  "tooMany",
  "missing dimension",
])("hides for %s", (reason) => {
  const { sync, show, hide, ghostsOf } = setup();
  if (reason === "unfinished") ghostsOf.mockReturnValue(undefined);
  if (reason === "empty list") ghostsOf.mockReturnValue([]);
  if (reason === "tooMany") ghostsOf.mockReturnValue("tooMany");
  expect(
    sync.execute({
      ...cmd,
      target: reason === "missing target" ? undefined : target,
      dimensionId: reason === "missing dimension" ? undefined : overworld,
      clipboard: reason === "copy" ? structureClipboard(target.box) : clipboard,
    }),
  ).toBe("none");
  expect(hide).toHaveBeenCalledWith(playerId);
  expect(show).not.toHaveBeenCalled();
});
