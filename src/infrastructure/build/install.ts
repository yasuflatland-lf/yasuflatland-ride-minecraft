import { system } from "@minecraft/server";
import { ChooseBoxStep } from "../../application/build/chooseBoxStep";
import { ChooseHeighted } from "../../application/build/chooseHeighted";
import { ChooseSideCylinder } from "../../application/build/chooseSideCylinder";
import { ChooseStairs } from "../../application/build/chooseStairs";
import { ChooseTerrain } from "../../application/build/chooseTerrain";
import { ClearSelection } from "../../application/build/clearSelection";
import { ConfirmHeighted } from "../../application/build/confirmHeighted";
import { ConfirmShape } from "../../application/build/confirmShape";
import {
  ConfirmStairs,
  ConfirmTerrace,
} from "../../application/build/confirmStairs";
import { ConfirmTerrain } from "../../application/build/confirmTerrain";
import { CopyBox } from "../../application/build/copyBox";
import { CopySelection } from "../../application/build/copySelection";
import { CutBox } from "../../application/build/cutBox";
import { EditJobs } from "../../application/build/editJobs";
import { EndBuildSession } from "../../application/build/endBuildSession";
import { EndPasting } from "../../application/build/endPasting";
import { HidePreview } from "../../application/build/hidePreview";
import { LeaveBuild } from "../../application/build/leaveBuild";
import { LiftPlacement } from "../../application/build/liftPlacement";
import { ListStructures } from "../../application/build/listStructures";
import { LoadStructure } from "../../application/build/loadStructure";
import {
  type MenuCases,
  MenuChoices,
} from "../../application/build/menuChoices";
import { OpenSelectionMenu } from "../../application/build/openSelectionMenu";
import { PasteAt } from "../../application/build/pasteAt";
import { PressGaps } from "../../application/build/pressGaps";
import { PressPasteAim } from "../../application/build/pressPasteAim";
import { PressUndo } from "../../application/build/pressUndo";
import { PressWand } from "../../application/build/pressWand";
import { ReceiveStructureAnnouncement } from "../../application/build/receiveStructureAnnouncement";
import { ResolvePasteTarget } from "../../application/build/resolvePasteTarget";
import { RotateBox } from "../../application/build/rotateBox";
import { RotatePasteAim } from "../../application/build/rotatePasteAim";
import { RotateSelection } from "../../application/build/rotateSelection";
import { SetPoint } from "../../application/build/setPoint";
import { ShowPreview } from "../../application/build/showPreview";
import { SpawnGlass } from "../../application/build/spawnGlass";
import { StepBackSelection } from "../../application/build/stepBackSelection";
import { StopTerrain } from "../../application/build/stopTerrain";
import { SurveyStructures } from "../../application/build/surveyStructures";
import { SyncGhosts } from "../../application/build/syncGhosts";
import { SyncTapTarget } from "../../application/build/syncTapTarget";
import { TapAir } from "../../application/build/tapAir";
import { TapStairGoal } from "../../application/build/tapStairGoal";
import { UndoEdit } from "../../application/build/undoEdit";
import { UpdateBuildModes } from "../../application/build/updateBuildModes";
import type { SpaceCheck } from "../../application/shared/ports/space";
import { placedGhosts } from "../../domain/build/ghost/block";
import { StructureScan } from "../../domain/build/placer/scan";
import { BUILD_SPEC } from "../../domain/build/spec";
import { cellOf } from "../../domain/shared/cells";
import { Debounces } from "../../domain/shared/debounce";
import type { PlayerId } from "../../domain/shared/ids";
import { consoleLogger } from "../shared/consoleLogger";
import { registerDropSweep } from "../shared/engine/dropSweep";
import { declareFormItem } from "../shared/forms/formItem";
import { registerSwitchRouter } from "../shared/switches/switchRouter";
import { type AimOverride, BedrockAimReader } from "./bedrock/bedrockAimReader";
import { BedrockBlockWorld } from "./bedrock/bedrockBlockWorld";
import { BedrockBuildPlayers } from "./bedrock/bedrockBuildPlayers";
import { BedrockFacingReader } from "./bedrock/bedrockFacingReader";
import { BedrockFeedback } from "./bedrock/bedrockFeedback";
import { BedrockGhosts } from "./bedrock/bedrockGhosts";
import { BedrockGroundProbe } from "./bedrock/bedrockGroundProbe";
import { BedrockStandReader } from "./bedrock/bedrockStandReader";
import { BedrockStructureCatalog } from "./bedrock/bedrockStructureCatalog";
import { bedrockStructureReader } from "./bedrock/bedrockStructureReader";
import { BedrockStructureStore } from "./bedrock/bedrockStructureStore";
import { BedrockTapTargets } from "./bedrock/bedrockTapTargets";
import { BedrockBuildMenus } from "./bedrock/buildMenus";
import { registerEditTick } from "./bedrock/handlers/editTick";
import { registerGhosts } from "./bedrock/handlers/ghosts";
import { registerModeTick } from "./bedrock/handlers/modeTick";
import { registerOutlineTick } from "./bedrock/handlers/outlineTick";
import { registerPasteControls } from "./bedrock/handlers/pasteControls";
import { registerSessions } from "./bedrock/handlers/sessions";
import { spawnGlassTarget } from "./bedrock/handlers/spawnGlass";
import { registerStructureAnnouncements } from "./bedrock/handlers/structureAnnouncements";
import { registerSurveyTick } from "./bedrock/handlers/surveyTick";
import { registerTapTarget } from "./bedrock/handlers/tapTarget";
import { registerWand } from "./bedrock/handlers/wand";
import {
  BUILD_UNDO_TYPE,
  PASTE_PLACE_TYPE,
  PASTE_ROTATE_TYPE,
  SELECTION_WAND_TYPE,
  SPAWN_GLASS_TYPE,
  STRUCTURE_PLACER_TYPE,
} from "./identifiers";
import { DynamicPropertyPlacerMemory } from "./persistence/dynamicPropertyPlacerMemory";
import { InMemoryAnnouncedStructures } from "./persistence/inMemoryAnnouncedStructures";
import { InMemorySessionRepository } from "./persistence/inMemorySessionRepository";
import { installBuildTestHooks } from "./testHooks/install";

export function installBuild(deps: {
  isProtected: SpaceCheck;
  isExcludedEntityType: (typeId: string) => boolean;
  uncopyableBlockTypes: readonly string[];
}): void {
  declareFormItem(SELECTION_WAND_TYPE);
  declareFormItem(STRUCTURE_PLACER_TYPE);
  declareFormItem(BUILD_UNDO_TYPE);
  declareFormItem(PASTE_ROTATE_TYPE);
  declareFormItem(PASTE_PLACE_TYPE);

  const announced = new InMemoryAnnouncedStructures();
  registerStructureAnnouncements(
    new ReceiveStructureAnnouncement(announced, consoleLogger),
  );
  const feedback = new BedrockFeedback();
  const ports = {
    blocks: new BedrockBlockWorld(deps),
    structures: new BedrockStructureStore(
      deps.isExcludedEntityType,
      deps.uncopyableBlockTypes,
    ),
  };
  const repo = new InMemorySessionRepository(ports.structures, consoleLogger);
  const { blocks } = ports;
  registerDropSweep((entity) => blocks.sweepDrop(entity));
  const aimOverrides = new Map<PlayerId, AimOverride>();
  const aim = new BedrockAimReader(aimOverrides);
  const onPlayerLeave = new Set<(id: PlayerId) => void>();
  const tapTargets = new BedrockTapTargets();
  const ghosts = new BedrockGhosts();
  const hidePreview = new HidePreview([tapTargets, ghosts]);
  system.run(() => tapTargets.sweep());
  registerGhosts(ghosts);
  const resolveTarget = new ResolvePasteTarget(repo, new BedrockGroundProbe());
  const pasteDebounce = new Debounces<PlayerId>(BUILD_SPEC.pasteRepeatTicks);
  const undoDebounce = new Debounces<PlayerId>(BUILD_SPEC.pasteRepeatTicks);
  const rotateDebounce = new Debounces<PlayerId>(
    BUILD_SPEC.rotateDebounceTicks,
  );
  const debounce = new Debounces<PlayerId>(BUILD_SPEC.pressDebounceTicks);
  const pressGaps = new PressGaps();
  const endSession = new EndBuildSession(repo, hidePreview, pressGaps);
  const modes = new UpdateBuildModes(repo, new LeaveBuild(repo, hidePreview));
  const players = new BedrockBuildPlayers();
  const facing = new BedrockFacingReader();
  const stand = new BedrockStandReader(facing);
  const jobs = new EditJobs(repo, blocks, feedback, consoleLogger, players);
  const clear = new ClearSelection(repo, feedback);
  const copyBox = new CopyBox(repo, ports.structures, feedback);
  const cutBox = new CutBox(
    repo,
    blocks,
    ports.structures,
    feedback,
    consoleLogger,
  );
  const rotateBox = new RotateBox(
    repo,
    blocks,
    players,
    ports.structures,
    feedback,
    consoleLogger,
  );
  const actions = {
    copy: copyBox,
    cut: cutBox,
  };
  const chooseHeighted = new ChooseHeighted(repo, feedback, blocks);
  const cases = {
    chooseBoxStep: new ChooseBoxStep(repo, actions, feedback, facing),
    fill: new ConfirmShape(repo, feedback, jobs),
    copy: new CopySelection(repo, copyBox, feedback, facing),
    endPasting: new EndPasting(repo, hidePreview),
    pasteAt: new PasteAt(
      repo,
      blocks,
      feedback,
      ports.structures,
      players,
      ghosts,
    ),
    chooseHeighted,
    chooseSideCylinder: new ChooseSideCylinder(
      repo,
      feedback,
      aim,
      chooseHeighted,
    ),
    confirmHeighted: new ConfirmHeighted(repo, feedback, jobs),
    chooseStairs: new ChooseStairs(repo, feedback),
    confirmTerrace: new ConfirmTerrace(repo, feedback, jobs, blocks),
    confirmStairs: new ConfirmStairs(repo, feedback, jobs, blocks),
    chooseTerrain: new ChooseTerrain(repo, feedback, blocks),
    stopTerrain: new StopTerrain(jobs, feedback),
    confirmTerrain: new ConfirmTerrain(repo, feedback, jobs, blocks),
    undo: new UndoEdit(
      repo,
      feedback,
      jobs,
      blocks,
      ports.structures,
      consoleLogger,
      players,
    ),
    clear,
  };
  const survey = new SurveyStructures(repo, bedrockStructureReader);
  const preview = new ShowPreview(
    repo,
    feedback,
    aim,
    resolveTarget,
    new SyncTapTarget(blocks, tapTargets),
    blocks,
    new SyncGhosts(survey, ghosts),
  );
  const memory = new DynamicPropertyPlacerMemory();
  const catalog = new BedrockStructureCatalog();
  const listStructures = new ListStructures(catalog, memory, announced);
  const loadStructure = new LoadStructure(
    repo,
    catalog,
    memory,
    feedback,
    stand,
    survey,
  );
  const pressPasteAim = new PressPasteAim(
    repo,
    cases.pasteAt,
    feedback,
    resolveTarget,
    facing,
    stand,
  );
  const rotatePasteAim = new RotatePasteAim(repo, memory, feedback);
  const menuCases = {
    confirmPaste: pressPasteAim,
    rotatePaste: rotatePasteAim,
    listStructures,
    liftPlacement: new LiftPlacement(repo, memory, feedback),
    loadStructure,
    openSelectionMenu: new OpenSelectionMenu(repo),
    ...cases,
    confirmShape: cases.fill,
  } satisfies MenuCases;
  const menuChoices = new MenuChoices(repo, menuCases, {
    blocks,
    feedback,
    refresh: (id, tick = system.currentTick) => preview.refresh(id, tick),
    currentTick: () => system.currentTick,
    refreshAfterPaste: (id) =>
      preview.refreshAfterPastePress(id, system.currentTick),
  });
  const menus = new BedrockBuildMenus(repo, menuChoices);
  const pressUndo = new PressUndo(
    new StepBackSelection(repo, feedback),
    cases.undo,
  );
  const glassDebounce = new Debounces<PlayerId>(BUILD_SPEC.pasteRepeatTicks);
  const glassTarget = spawnGlassTarget({
    spawnGlass: new SpawnGlass(blocks, feedback),
    debounce: glassDebounce,
  });
  registerSwitchRouter({ [SPAWN_GLASS_TYPE]: () => [glassTarget] });
  onPlayerLeave.add((id) => glassDebounce.forget(id));
  const routes = registerPasteControls({
    pressUndo,
    undoDebounce,
    repo,
    pressGaps,
    pressPasteAim,
    rotatePasteAim,
    rotateSelection: new RotateSelection(repo, rotateBox, feedback, blocks),
    pasteDebounce,
    rotateDebounce,
    refresh: (id, tick) => preview.refresh(id, tick),
    refreshAfterPastePress: (id, tick) =>
      preview.refreshAfterPastePress(id, tick),
  });
  const pressWand = new PressWand(
    repo,
    {
      setPoint: new SetPoint(repo, blocks, feedback),
      tapAir: new TapAir(repo, feedback, blocks),
      tapStairGoal: new TapStairGoal(repo, feedback),
      pressPasteAim,
      onPasted: (id, tick) => preview.refreshAfterPastePress(id, tick),
    },
    blocks,
  );
  const wand = { repo, aim, menus, pressWand, debounce };
  registerWand({ ...wand, pasteDebounce, pressGaps });
  const pressTapTarget = registerTapTarget({ ...wand, targets: tapTargets });
  registerModeTick(modes);
  registerOutlineTick(preview);
  registerSurveyTick(survey, preview);
  registerSessions(
    endSession,
    cases.endPasting,
    cases.stopTerrain,
    debounce,
    pasteDebounce,
    rotateDebounce,
    undoDebounce,
    (id) => {
      for (const listener of onPlayerLeave) listener(id);
    },
  );
  registerEditTick(jobs);
  if (__TEST_HOOKS__)
    installBuildTestHooks({
      stand,
      repo,
      feedback,
      blocks,
      aim,
      aimOverrides,
      preview,
      tapTargets,
      ghosts,
      pressTapTarget,
      pressWand,
      modes,
      routes,
      menuCases,
      menuChoices,
      pressUndo,
      endSession,
      liftPlacement: menuCases.liftPlacement,
      listStructures,
      loadStructure,
      structures: ports.structures,
      onPlayerLeave,
      openSurvey(handle) {
        const cells = bedrockStructureReader.open(handle);
        if (!cells) return undefined;
        const size = cells.size;
        const scan = new StructureScan(cells, {
          findFront: true,
          ghostLimit: BUILD_SPEC.ghostLimit,
        });
        const origin = cellOf({ x: 0, y: 0, z: 0 });
        return {
          scan,
          cells: size.x * size.y * size.z,
          countGhosts() {
            const blocks = scan.ghosts;
            return blocks === "tooMany"
              ? blocks
              : placedGhosts(blocks, size, 0, origin).length;
          },
        };
      },
    });
}
