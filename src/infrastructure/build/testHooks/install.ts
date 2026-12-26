import type { Player } from "@minecraft/server";
import type { EndBuildSession } from "../../../application/build/endBuildSession";
import type { LiftPlacement } from "../../../application/build/liftPlacement";
import type { ListStructures } from "../../../application/build/listStructures";
import type { LoadStructure } from "../../../application/build/loadStructure";
import type { MenuChoices } from "../../../application/build/menuChoices";
import type { OpenSelectionMenu } from "../../../application/build/openSelectionMenu";
import type { StandReader } from "../../../application/build/ports/stand";
import type { PressUndo } from "../../../application/build/pressUndo";
import type { PressWand } from "../../../application/build/pressWand";
import type { ShowPreview } from "../../../application/build/showPreview";
import type { UndoEdit } from "../../../application/build/undoEdit";
import type { UpdateBuildModes } from "../../../application/build/updateBuildModes";
import type { PlayerId } from "../../../domain/shared/ids";
import type {
  AimOverride,
  BedrockAimReader,
} from "../bedrock/bedrockAimReader";
import type { BedrockBlockWorld } from "../bedrock/bedrockBlockWorld";
import type { BedrockFeedback } from "../bedrock/bedrockFeedback";
import type { BedrockGhosts } from "../bedrock/bedrockGhosts";
import type { BedrockStructureStore } from "../bedrock/bedrockStructureStore";
import type { BedrockTapTargets } from "../bedrock/bedrockTapTargets";
import type { PasteControlRoutes } from "../bedrock/handlers/pasteControls";
import type { InMemorySessionRepository } from "../persistence/inMemorySessionRepository";
import { DescribeBuild } from "./describeBuild";
import { recordMessages } from "./recordMessages";
import { TestAimReader } from "./testAim";
import { registerTestTap } from "./testCorner";
import { registerTestEdit } from "./testEdit";
import { registerTestGhosts } from "./testGhosts";
import { registerTestInput } from "./testInput";
import { registerTestMode } from "./testMode";
import { registerTestPress } from "./testPress";
import { registerTestStructures } from "./testStructures";
import { type OpenSurvey, registerTestSurvey } from "./testSurvey";
import { registerTestTapTarget } from "./testTapTarget";

export interface BuildTestHookParts {
  repo: InMemorySessionRepository;
  feedback: BedrockFeedback;
  blocks: BedrockBlockWorld;
  aim: BedrockAimReader;
  aimOverrides: Map<PlayerId, AimOverride>;
  preview: ShowPreview;
  ghosts: BedrockGhosts;
  tapTargets: BedrockTapTargets;
  pressTapTarget: (player: Player, entityId: string, defer?: boolean) => void;
  pressWand: PressWand;
  modes: UpdateBuildModes;
  routes: PasteControlRoutes;
  menuCases: { undo: UndoEdit; openSelectionMenu: OpenSelectionMenu };
  menuChoices: MenuChoices;
  pressUndo: PressUndo;
  endSession: EndBuildSession;
  stand: StandReader;
  liftPlacement: LiftPlacement;
  listStructures: ListStructures;
  loadStructure: LoadStructure;
  structures: BedrockStructureStore;
  openSurvey: OpenSurvey;
  onPlayerLeave: Set<(id: PlayerId) => void>;
}

export function installBuildTestHooks(ctx: BuildTestHookParts): void {
  const messages = recordMessages(ctx.feedback);
  const testAim = new TestAimReader(ctx.aimOverrides);
  ctx.onPlayerLeave.add((playerId) => {
    ctx.aimOverrides.delete(playerId);
    messages.forget(playerId);
  });

  registerTestInput(testAim);
  registerTestGhosts(ctx.ghosts);
  registerTestTapTarget(ctx.tapTargets, ctx.pressTapTarget);
  registerTestTap(
    ctx.repo,
    ctx.feedback,
    ctx.blocks,
    ctx.menuCases.openSelectionMenu,
    ctx.aim,
    ctx.pressWand,
  );
  registerTestMode(ctx.modes, ctx.repo);
  registerTestStructures(ctx.listStructures);
  registerTestSurvey(ctx.openSurvey);
  const describe = new DescribeBuild(ctx.repo, ctx.menuChoices);
  registerTestPress(ctx.routes, ctx.pressWand, describe, messages);
  registerTestEdit(
    ctx.menuChoices,
    ctx.menuCases.undo,
    ctx.pressUndo,
    describe,
    messages,
    ctx.repo,
    ctx.endSession,
    ctx.structures,
    ctx.loadStructure,
    ctx.liftPlacement,
    ctx.stand,
    ctx.ghosts,
    { aim: testAim, preview: ctx.preview },
  );
}
