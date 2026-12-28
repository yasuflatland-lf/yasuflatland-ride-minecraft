import { vi } from "vitest";
import { ChooseBoxStep } from "../../../../src/application/build/chooseBoxStep";
import { ChooseHeighted } from "../../../../src/application/build/chooseHeighted";
import { ChooseSideCylinder } from "../../../../src/application/build/chooseSideCylinder";
import { ChooseStairs } from "../../../../src/application/build/chooseStairs";
import { ChooseTerrain } from "../../../../src/application/build/chooseTerrain";
import { ClearSelection } from "../../../../src/application/build/clearSelection";
import { CopyBox } from "../../../../src/application/build/copyBox";
import { CutBox } from "../../../../src/application/build/cutBox";
import { EndPasting } from "../../../../src/application/build/endPasting";
import { HidePreview } from "../../../../src/application/build/hidePreview";
import { LiftPlacement } from "../../../../src/application/build/liftPlacement";
import { MenuChoices } from "../../../../src/application/build/menuChoices";
import { OpenSelectionMenu } from "../../../../src/application/build/openSelectionMenu";
import { PasteAt } from "../../../../src/application/build/pasteAt";
import type { PlacerMemory } from "../../../../src/application/build/ports/placerMemory";
import { PressPasteAim } from "../../../../src/application/build/pressPasteAim";
import { ResolvePasteTarget } from "../../../../src/application/build/resolvePasteTarget";
import { RotatePasteAim } from "../../../../src/application/build/rotatePasteAim";
import { cellBox } from "../../../../src/domain/build/box";
import type { SelectedFlow } from "../../../../src/domain/build/flow/selectedFlow";
import { selectionOf } from "../../../../src/domain/build/selection";
import { type Cell, cellOf } from "../../../../src/domain/shared/cells";
import { buildFixture } from "../../../support/buildFixture";
import { tappedSelection } from "../../../support/buildSelection";
import { selectBetween } from "../../../support/buildSession";
import { stone } from "../../../support/buildValues";
import {
  FakeBuildPlayers,
  FakeFeedback,
  FakeGroundProbe,
  type FakeSessions,
  FakeWorld,
  fakePlacerMemory,
  overworld,
} from "../fakes";
import { FakeStructureStore } from "./structureStore";

export const from = cellOf({ x: 0, y: 60, z: 0 });
export const to = cellOf({ x: 4, y: 60, z: 6 });
export function selected(
  from: Cell,
  to: Cell,
  menuLevel: "root" | "build" = "root",
): SelectedFlow {
  return {
    kind: "selected",
    menuLevel,
    ...tappedSelection(
      selectionOf(overworld, cellBox(from, to), stone),
      from,
      to,
    ),
  };
}
export const endpoint = selected(from, to);

export function menuCasesFor(
  repo: FakeSessions,
  world = new FakeWorld(),
  memory: PlacerMemory = fakePlacerMemory(),
  structures = new FakeStructureStore(world),
  feedback = new FakeFeedback(),
) {
  const resolve = new ResolvePasteTarget(repo, new FakeGroundProbe());
  const paste = new PasteAt(
    repo,
    world,
    feedback,
    structures,
    new FakeBuildPlayers(),
    { hide: () => {} },
  );
  const confirmPaste = new PressPasteAim(
    repo,
    paste,
    feedback,
    resolve,
    {
      facingOf: () => "east",
    },
    { standOf: () => undefined },
  );
  const rotate = new RotatePasteAim(repo, memory, feedback);
  return {
    confirmPaste: {
      hasTarget: vi.fn(confirmPaste.hasTarget.bind(confirmPaste)),
      confirm: vi.fn(confirmPaste.confirm.bind(confirmPaste)),
    },
    rotatePaste: { execute: vi.fn((cmd) => rotate.execute(cmd)) },
    listStructures: {
      firstStep: vi.fn(() => ({
        packs: [],
        direct: [],
        typed: [],
        dropped: false,
      })),
      rowsOf: vi.fn(() => []),
    },
    liftPlacement: {
      execute: vi.fn((cmd) =>
        new LiftPlacement(repo, memory, feedback).execute(cmd),
      ),
    },
    loadStructure: { execute: vi.fn() },
    openSelectionMenu: {
      execute: vi.fn((cmd) => new OpenSelectionMenu(repo).execute(cmd)),
    },
    chooseBoxStep: {
      execute: vi.fn((cmd) =>
        new ChooseBoxStep(
          repo,
          {
            copy: new CopyBox(
              repo,
              new FakeStructureStore(),
              new FakeFeedback(),
            ),
            cut: new CutBox(
              repo,
              new FakeWorld(),
              new FakeStructureStore(),
              new FakeFeedback(),
              { warn: () => {} },
            ),
          },
          new FakeFeedback(),
          { facingOf: () => "east" },
        ).execute(cmd),
      ),
    },
    confirmShape: { execute: vi.fn() },
    chooseHeighted: {
      execute: vi.fn((cmd) =>
        new ChooseHeighted(repo, new FakeFeedback(), world).execute(cmd),
      ),
    },
    chooseSideCylinder: {
      execute: vi.fn((cmd) =>
        new ChooseSideCylinder(
          repo,
          new FakeFeedback(),
          { aim: () => undefined },
          new ChooseHeighted(repo, new FakeFeedback(), world),
        ).execute(cmd),
      ),
    },
    confirmHeighted: { execute: vi.fn() },
    chooseStairs: {
      execute: vi.fn((cmd) =>
        new ChooseStairs(repo, new FakeFeedback()).execute(cmd),
      ),
    },
    confirmTerrace: { execute: vi.fn() },
    confirmStairs: { execute: vi.fn() },
    chooseTerrain: {
      execute: vi.fn((cmd) =>
        new ChooseTerrain(repo, new FakeFeedback(), world).execute(cmd),
      ),
    },
    confirmTerrain: { execute: vi.fn() },
    stopTerrain: { execute: vi.fn() },
    copy: { execute: vi.fn() },
    endPasting: {
      execute: vi.fn((cmd) =>
        new EndPasting(repo, new HidePreview([])).execute(cmd),
      ),
    },
    undo: { execute: vi.fn() },
    clear: {
      execute: vi.fn((cmd) =>
        new ClearSelection(repo, new FakeFeedback()).execute(cmd),
      ),
    },
  };
}

export function menuUi() {
  return {
    currentTick: () => 17,
    refreshAfterPaste: vi.fn(),
    refresh: vi.fn(),
  };
}

export function setupMenuChoices() {
  const { repo, session, world, structures, feedback } = buildFixture();
  selectBetween(session, { dimensionId: overworld, from, to, material: stone });
  const memory = fakePlacerMemory();
  const cases = menuCasesFor(repo, world, memory, structures, feedback);
  const ui = menuUi();
  const choices = new MenuChoices(repo, cases, {
    blocks: world,
    feedback,
    ...ui,
  });
  return {
    repo,
    world,
    structures,
    session,
    cases,
    choices,
    ...ui,
    feedback,
    memory,
  };
}
