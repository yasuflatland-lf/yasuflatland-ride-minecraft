import type { Player, RawMessage } from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { MenuChoices } from "../../../src/application/build/menuChoices";
import { cellBox } from "../../../src/domain/build/box";
import {
  borrowedClipboard,
  liftOf,
} from "../../../src/domain/build/clipboard/clipboard";
import {
  buildMenu,
  closeBuildMenu,
  contentsMenu,
  openBuildMenu,
  pasteMenu,
  placerMenu,
  shapeMenu,
  stairContentsMenu,
  terraceMenu,
  terrainMenu,
  utilityMenu,
} from "../../../src/domain/build/flow/menu";
import type { BuildFlow } from "../../../src/domain/build/flow/state";
import { isRoofKind } from "../../../src/domain/build/roof/roof";
import { selectionOf } from "../../../src/domain/build/selection";
import type { BuildSession } from "../../../src/domain/build/session";
import { TERRACE_ROLES } from "../../../src/domain/build/stairs/contents";
import { stairCellCount } from "../../../src/domain/build/stairs/roles";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import type { StructureInfo } from "../../../src/domain/build/structure/info";
import type { Cell } from "../../../src/domain/shared/cells";
import { cellOf } from "../../../src/domain/shared/cells";
import { BedrockBuildMenus } from "../../../src/infrastructure/build/bedrock/buildMenus";
import { BUILD_FORM } from "../../../src/infrastructure/build/identifiers";
import {
  FakeFeedback,
  FakeSessions,
  FakeWorld,
  overworld,
} from "../../application/build/fakes";
import {
  endpoint,
  from,
  menuCasesFor,
  menuUi,
  to,
} from "../../application/build/fakes/menuChoices";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import { structureClipboard } from "../../support/buildClipboard";
import {
  addHistory,
  type MenuState,
  menuExamples,
  menuState,
  prepareMenuState,
} from "../../support/buildMenuStates";
import {
  confirmStairContents,
  holdClipboard as copyToClipboard,
  enterHeightStep,
  selectBetween,
} from "../../support/buildSession";
import { playerId, stone } from "../../support/buildValues";
import { fakeBedrock as engine } from "../../support/fakeBedrock";

type Answer = {
  canceled?: boolean;
  cancelationReason?: string;
  selection?: number;
  formValues?: string[];
};
const ui = vi.hoisted(() => {
  const answers: (Answer | Promise<Answer>)[] = [];
  const forms: Form[] = [];
  class Form {
    buttons: RawMessage[] = [];
    heading: RawMessage | undefined;
    message: RawMessage | undefined;

    title(label: RawMessage) {
      this.heading = label;
      return this;
    }
    body(label: RawMessage) {
      this.message = label;
      return this;
    }
    button(label: RawMessage) {
      this.buttons.push(label);
      return this;
    }
    textField(label: RawMessage) {
      this.message = label;
      return this;
    }
    async show() {
      forms.push(this);
      if (ui.respond) return ui.respond();
      return answers.shift() ?? {};
    }
  }
  return {
    answers,
    forms,
    Form,
    respond: undefined as undefined | (() => Promise<Answer>),
  };
});
vi.mock("@minecraft/server", async () =>
  (await import("../../support/fakeBedrock")).fakeBedrockModule(),
);
vi.mock("@minecraft/server-ui", () => ({
  FormCancelationReason: { UserBusy: "UserBusy", UserClosed: "UserClosed" },
  ActionFormData: ui.Form,
  ModalFormData: ui.Form,
}));
beforeEach(() => {
  engine.tick = 17;
  ui.answers.length = 0;
  ui.forms.length = 0;
});

function setup(
  packs: string[] = [],
  dropped = false,
  typed: StructureInfo[] = [],
) {
  const repo = new FakeSessions();
  const session = repo.getOrCreate(playerId);
  select(session);
  const world = new FakeWorld();
  const cases = menuCasesFor(repo, world);
  const refresh = vi.fn();
  const feedback = new FakeFeedback();
  const listStructures = {
    firstStep: () => ({
      dropped,
      packs,
      typed,
      direct: [
        {
          name: structureHandle(packs.length ? "house" : "house:a"),
          size: { x: 2, y: 3, z: 4 },
        },
        { name: structureHandle("world:b"), size: { x: 64, y: 384, z: 64 } },
      ],
    }),
    rowsOf: (pack: string) =>
      pack === "empty"
        ? []
        : [
            {
              name: structureHandle("house:cabin"),
              size: { x: 3, y: 4, z: 5 },
            },
          ],
  };
  const choices = new MenuChoices(
    repo,
    { ...cases, listStructures },
    {
      blocks: world,
      feedback,
      ...menuUi(),
      currentTick: () => engine.tick,
      refresh,
    },
  );
  const player = {
    id: playerId,
    isValid: true,
  } as unknown as Player;
  const menus = new BedrockBuildMenus(repo, choices);
  return {
    choices,
    repo,
    world,
    session,
    cases,
    player,
    menus,
    refresh,
    feedback,
  };
}
function shapeAnswers(flow: BuildFlow, id: string): Answer[] {
  const root = shapeMenu(flow, undefined);
  const direct = root.findIndex((entry) => entry.id === id);
  if (direct >= 0) return [{ selection: direct }];
  return [
    { selection: root.findIndex((entry) => entry.id === "buildShape") },
    {
      selection: buildMenu(openBuildMenu(flow)).findIndex(
        (entry) => entry.id === id,
      ),
    },
  ];
}

const labels = (entries: { id: keyof typeof BUILD_FORM }[]) =>
  entries.map(({ id }) => ({
    translate: BUILD_FORM[id],
  }));

function select(
  session: BuildSession,
  a: Cell = from,
  b: Cell = to,
  material = stone,
  range = OVERWORLD_RANGE,
) {
  session.clearSelection();
  return selectBetween(session, {
    dimensionId: overworld,
    from: a,
    to: b,
    material,
    range,
  });
}

function enterPaste(session: BuildSession) {
  const box = cellBox(from, from);
  return copyToClipboard(
    session,
    selectionOf(overworld, box, stone),
    structureClipboard(box, () => stone),
  );
}

const shownEndpoint = { ...endpoint, rootShown: true } as const;

function structureLabel({ name, size }: StructureInfo) {
  return { text: `${name}  ${size.x}x${size.y}x${size.z}` };
}

function menuCase(input: MenuState) {
  const { family: f, width, rise, depth } = input;
  const directOnly = f.kind === "structure" && f.page === "direct";
  const context = setup(directOnly ? [] : ["house"], false, [
    {
      name: structureHandle("typed:hut"),
      size: { x: width, y: rise, z: depth },
    },
  ]);
  const { session, menus, player, world, choices } = context;
  const flow = prepareMenuState(session, endpoint.selection, input);
  const shape = () => menus.showShapeMenu(player);
  const paste = () => menus.showPasteMenu(player);
  function form(
    open: () => Promise<void>,
    title: string,
    buttons: RawMessage[],
    prefix: Answer[] = [],
    message?: RawMessage,
  ) {
    return {
      ...context,
      open,
      prefix,
      buttons,
      heading: { translate: title },
      message,
    };
  }
  if (f.kind === "structure") {
    const picker = () => menus.showStructurePicker(player);
    const { packs, direct, typed } = choices.openStructurePicker();
    const buttons = [
      ...packs.map((pack) => ({
        translate: BUILD_FORM.structurePack,
        with: [pack],
      })),
      ...direct.map(structureLabel),
      ...typed.map(structureLabel),
      { translate: BUILD_FORM.typeName },
    ];
    if (f.page === "typed")
      return form(
        picker,
        BUILD_FORM.typeName,
        [],
        [{ selection: buttons.length - 1 }],
        { translate: BUILD_FORM.typeNameLabel },
      );
    if (f.page !== "pack")
      return form(picker, BUILD_FORM.pickStructureTitle, buttons);
    const pack = packs[0];
    if (!pack) throw new Error("Expected a pack");
    return form(
      picker,
      BUILD_FORM.pickStructureTitle,
      [
        ...choices.openStructurePack(pack, playerId).map(structureLabel),
        { translate: BUILD_FORM.back },
      ],
      [{ selection: 0 }],
      { translate: BUILD_FORM.structurePackBody, with: [pack] },
    );
  }
  switch (flow.kind) {
    case "idle":
    case "point1":
      return form(
        () => menus.showUtilityMenu(player),
        BUILD_FORM.utilityTitle,
        labels(utilityMenu(session)),
      );
    case "selected": {
      if (flow.menuLevel === "root")
        return form(
          shape,
          BUILD_FORM.shapeTitle,
          labels(shapeMenu(flow, undefined)),
        );
      return form(
        shape,
        BUILD_FORM.buildShapeTitle,
        labels(buildMenu(flow)),
        shapeAnswers(closeBuildMenu(flow), "buildShape"),
      );
    }
    case "heightStep": {
      const buttons = labels(contentsMenu(flow));
      // Unlike showContentsMenu, this exercises shape-loop dispatch to contents under the same lock.
      if (flow.heightedKind === "cylinder" && flow.liveHeight > 1) {
        const root = select(session, flow.taps.from, flow.taps.to);
        return form(
          shape,
          BUILD_FORM.solidTitle,
          buttons,
          shapeAnswers(root, "cylinder"),
        );
      }
      return form(
        () => menus.showContentsMenu(player),
        isRoofKind(flow.heightedKind)
          ? BUILD_FORM.roofTitle
          : BUILD_FORM.solidTitle,
        buttons,
      );
    }
    case "stairContents": {
      if (flow.op === "stairs") {
        const keys = {
          ...BUILD_FORM,
          passage: BUILD_FORM.stairPassage,
          fillBelow: BUILD_FORM.stairFillBelow,
        };
        return form(
          () => menus.showStairContentsMenu(player),
          BUILD_FORM.stairContentsTitle,
          stairContentsMenu(flow).map(({ id }) => ({ translate: keys[id] })),
        );
      }
      const count = stairCellCount(
        flow.staircase,
        TERRACE_ROLES,
        world.heightRange(overworld),
      );
      return form(
        () => menus.showTerraceMenu(player),
        BUILD_FORM.terraceTitle,
        labels(terraceMenu(flow)),
        [],
        { translate: BUILD_FORM.terraceBody, with: [String(count)] },
      );
    }
    case "terrainConfirm": {
      if (f.kind !== "removeAbove" && f.kind !== "fillBelow")
        throw new Error("Expected terrain range");
      world.heightRanges.set(overworld, f.range);
      const model = choices.openTerrainConfirm(playerId);
      if (!model) throw new Error("Expected terrain confirmation");
      const { sides, minY, maxY } = model;
      const root = select(
        session,
        flow.taps.from,
        flow.taps.to,
        stone,
        f.range,
      );
      return form(
        shape,
        BUILD_FORM[`${f.kind}Title`],
        labels(terrainMenu(flow)),
        shapeAnswers(root, f.kind),
        {
          translate: BUILD_FORM[`${f.kind}Body`],
          with: [sides.x, sides.z, minY, maxY].map(String),
        },
      );
    }
    case "pasteAim": {
      const clipboard = session.clipboard;
      if (!clipboard) throw new Error("Expected clipboard");
      if (clipboard.contents.kind !== "borrowed")
        return form(paste, BUILD_FORM.utilityTitle, labels(pasteMenu(false)));
      return form(
        paste,
        BUILD_FORM.placerTitle,
        labels(placerMenu(false)),
        [],
        {
          translate: BUILD_FORM.placerLift,
          with: [String(liftOf(clipboard))],
        },
      );
    }
    default:
      throw new Error(`Unexpected flow ${flow.kind}`);
  }
}

it("forms show the domain menu model", async () => {
  await fc.assert(
    fc.property(menuState, async (input) => {
      const test = menuCase(input);
      const { menus, player, session } = test;
      ui.forms.length = 0;
      if (session.flow.kind !== "selected") await menus.showShapeMenu(player);
      if (!contentsMenu(session.flow).length)
        await menus.showContentsMenu(player);
      if (!stairContentsMenu(session.flow).length)
        await menus.showStairContentsMenu(player);
      if (!terraceMenu(session.flow).length)
        await menus.showTerraceMenu(player);
      expect(ui.forms).toHaveLength(0);
      ui.answers.push(...test.prefix, { canceled: true });
      await test.open();
      ui.answers.length = 0;
      const index = test.prefix.length;
      if (!index) expect(ui.forms).toHaveLength(test.buttons.length ? 1 : 0);
      if (index || test.buttons.length) {
        const { heading, buttons, message } = test;
        expect(ui.forms[index]).toEqual({ heading, buttons, message });
      }
    }),
    { numRuns: 100, examples: menuExamples.map((s) => [s]) },
  );
});

const response = fc.oneof(
  fc.nat(10),
  fc.constantFrom("dismiss", "busy", "leave", "throw"),
);
type Response = typeof response extends fc.Arbitrary<infer T> ? T : never;
function exampleAnswers({ family }: MenuState): Response[] {
  if (family.kind === "selected" && family.level === "build")
    return ["dismiss", "dismiss"];
  if (family.kind === "borrowed")
    return ["raise", "chooseStructure"].map((id) =>
      placerMenu(false).findIndex((entry) => entry.id === id),
    );
  if (family.kind === "structure" && family.page === "pack")
    return [1, "dismiss"];
  if (family.kind === "stairs") return ["busy"];
  if (family.kind === "removeAbove") return ["throw"];
  if (family.kind === "own") return ["leave"];
  return [0];
}

it("the form lock is always released", async () => {
  using _warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  await fc.assert(
    fc.property(
      menuState,
      fc.array(response, { maxLength: 10 }),
      async (input, answers) => {
        const { menus, session, player, open, prefix, buttons } =
          menuCase(input);
        const sequence: (Answer | Response)[] = [...prefix, ...answers];
        // The adapter catches show errors, so assert the recorded counts after it returns.
        const probes: [number, number][] = [];
        ui.forms.length = 0;
        let probing = false;
        ui.respond = async () => {
          if (probing) return { canceled: true };
          probing = true;
          const before = ui.forms.length;
          await menus.showStructurePicker(player);
          if (session.flow.kind === "selected")
            await menus.showShapeMenu(player);
          if (session.flow.kind === "heightStep")
            await menus.showContentsMenu(player);
          const same = ui.forms.length - before;
          await menus.showStructurePicker({
            id: "other",
            isValid: true,
          } as Player);
          probes.push([same, ui.forms.length - before - same]);
          probing = false;
          const answer = sequence.shift() ?? "dismiss";
          if (typeof answer === "object") return answer;
          if (typeof answer === "number") return { selection: answer };
          if (answer === "throw") throw new Error("form unavailable");
          if (answer === "leave") {
            Object.assign(player, { isValid: false });
            return { selection: 0 };
          }
          return answer === "busy"
            ? { canceled: true, cancelationReason: "UserBusy" }
            : { canceled: true };
        };
        try {
          await open();
        } finally {
          ui.respond = undefined;
        }
        Object.assign(player, { isValid: true });
        ui.forms.length = 0;
        await menus.showStructurePicker(player);
        expect(
          ui.forms,
          "same player can reopen after completion",
        ).toHaveLength(1);
        if (buttons.length || prefix.length)
          expect(probes.length).toBeGreaterThan(prefix.length);
        if (
          input.family.kind === "selected" &&
          input.family.level === "build" &&
          answers[0] === "dismiss"
        )
          expect(probes.length).toBeGreaterThanOrEqual(3);
        for (const probe of probes) expect(probe).toEqual([0, 1]);
      },
    ),
    {
      numRuns: 100,
      examples: menuExamples.map<[MenuState, Response[]]>((s) => [
        s,
        exampleAnswers(s),
      ]),
    },
  );
});

it("accepts a line menu response after opening clears the undo target", async () => {
  const { session, menus, player, cases } = setup();
  const line = select(session, from, cellOf({ ...from, x: 4 }));
  ui.answers.push({
    selection: shapeMenu(line, undefined).findIndex(
      (entry) => entry.id === "cancel",
    ),
  });

  await menus.showShapeMenu(player);

  expect(cases.clear.execute).toHaveBeenCalledExactlyOnceWith({ playerId });
  expect(session.flow.kind).toBe("idle");
});

it.each(["back", "dismiss", "unanswered"] as const)(
  "returns from build %s to the unchanged root",
  async (answer) => {
    const { session, menus, player, refresh } = setup();
    const build = openBuildMenu(endpoint);
    ui.answers.push(
      ...shapeAnswers(endpoint, "buildShape"),
      answer === "back"
        ? {
            selection: buildMenu(build).findIndex(
              (entry) => entry.id === "back",
            ),
          }
        : answer === "dismiss"
          ? { canceled: true }
          : {},
      { canceled: true },
    );
    await menus.showShapeMenu(player);
    expect(ui.forms.map((form) => form.heading)).toEqual([
      { translate: BUILD_FORM.shapeTitle },
      { translate: BUILD_FORM.buildShapeTitle },
      { translate: BUILD_FORM.shapeTitle },
    ]);
    expect(ui.forms[0]?.buttons).toEqual(
      labels(shapeMenu(endpoint, undefined)),
    );
    expect(ui.forms[2]?.buttons).toEqual(
      labels(shapeMenu(shownEndpoint, undefined)),
    );
    expect(refresh).toHaveBeenCalledWith(playerId, engine.tick);
    expect(session.flow).toEqual(shownEndpoint);
  },
);

it("keeps a refused side-cylinder choice at the build level", async () => {
  const { session, menus, player, cases } = setup();
  cases.chooseSideCylinder.execute.mockImplementation(() => {});
  ui.answers.push(...shapeAnswers(endpoint, "sideCylinder"));
  await menus.showShapeMenu(player);
  expect(session.flow).toEqual(openBuildMenu(shownEndpoint));
  ui.answers.push({ canceled: true });
  await menus.showUtilityMenu(player);
  expect(ui.forms.at(-1)?.heading).toEqual({
    translate: BUILD_FORM.shapeTitle,
  });
  expect(session.flow).toEqual(shownEndpoint);
});

it("keeps a dismissed root selection and clears it on Cancel", async () => {
  const { session, menus, player, cases } = setup();
  for (const answer of [
    { canceled: true },
    { cancelationReason: "UserClosed" },
  ]) {
    ui.answers.push(answer);
    await menus.showUtilityMenu(player);
    expect(session.flow).toEqual(shownEndpoint);
    expect(cases.clear.execute).not.toHaveBeenCalled();
  }
  expect(ui.forms.map((form) => form.buttons)).toEqual([
    labels(shapeMenu(endpoint, undefined)),
    labels(shapeMenu(shownEndpoint, undefined)),
  ]);
  ui.answers.push(...shapeAnswers(shownEndpoint, "cancel"));
  await menus.showUtilityMenu(player);
  expect(cases.clear.execute).toHaveBeenCalledExactlyOnceWith({ playerId });
  expect(session.flow.kind).toBe("idle");
});

it("returns to aiming on contents Cancel", async () => {
  const { session, menus, player } = setup();
  enterHeightStep(session, "gable");
  ui.answers.push({ selection: 2 });
  await menus.showContentsMenu(player);
  expect(session.flow.kind).toBe("point1");
});

it("labels Stop first in the root and the otherwise empty idle utility menu", async () => {
  const { session, menus, player, cases } = setup();
  session.beginEdit("terrain");
  ui.answers.push({ selection: 0 }, { selection: 0 });
  await menus.showUtilityMenu(player);
  expect(ui.forms[0]?.buttons[0]).toEqual({
    translate: "yasu_build.form.stop_terrain",
  });
  session.clearSelection();
  await menus.showUtilityMenu(player);
  expect(ui.forms[1]?.buttons).toEqual([
    { translate: "yasu_build.form.stop_terrain" },
  ]);
  expect(cases.stopTerrain.execute).toHaveBeenCalledTimes(2);
});

it("opens no form for an idle session without history or a confirmed box", async () => {
  const { session, menus, player } = setup();
  session.clearSelection();
  expect(utilityMenu(session)).toEqual([]);
  ui.forms.length = 0;
  await menus.showUtilityMenu(player);
  expect(ui.forms).toHaveLength(0);
});

it("keeps the confirmed box after utility dismissal and forgets it on Clear", async () => {
  const { session, menus, player } = setup();
  const selection = selectionOf(overworld, cellBox(from, to), stone);
  session.confirmBox(selection);
  ui.answers.push({ canceled: true });
  await menus.showUtilityMenu(player);
  expect(session.confirmedBox).toBe(selection);
  ui.answers.push({
    selection: utilityMenu(session).findIndex(({ id }) => id === "clear"),
  });
  await menus.showUtilityMenu(player);
  expect(session.confirmedBox).toBeUndefined();
});

it.each(["shape", "roof", "paste"] as const)(
  "ignores %s responses after disconnection",
  async (stage) => {
    const { session, menus, player, cases } = setup();
    let close!: (answer: Answer) => void;
    if (stage === "roof") enterHeightStep(session, "hip");
    if (stage === "paste") {
      enterPaste(session);
    }
    ui.answers.push(
      new Promise((resolve) => {
        close = resolve;
      }),
    );
    const pending =
      stage === "shape"
        ? menus.showShapeMenu(player)
        : stage === "roof"
          ? menus.showContentsMenu(player)
          : menus.showPasteMenu(player);
    await vi.waitFor(() => expect(ui.forms).toHaveLength(1));
    vi.clearAllMocks();
    Object.assign(player, { isValid: false });
    close({ selection: 0 });
    await pending;
    for (const action of Object.values(cases).filter(
      (action) => action !== cases.openSelectionMenu,
    ))
      expect(Object.values(action)[0]).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "warns on error only for valid players (%s)",
  async (valid) => {
    const { menus, player } = setup();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    let reject!: (reason: Error) => void;
    ui.answers.push(
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
    );
    const pending = menus.showShapeMenu(player);
    Object.assign(player, { isValid: valid });
    reject(new Error("form unavailable"));
    await pending;
    expect(warn).toHaveBeenCalledTimes(valid ? 1 : 0);
    warn.mockRestore();
  },
);

it.each(["copy", "cut"] as const)(
  "enters paste aiming directly with %s",
  async (kind) => {
    const { menus, player, session } = setup();
    ui.answers.push({
      selection: shapeMenu(endpoint, undefined).findIndex((e) => e.id === kind),
    });
    await menus.showShapeMenu(player);
    expect(session.flow.kind).toBe("pasteAim");
    expect(ui.forms).toHaveLength(1);
  },
);

function removeAboveAnswer() {
  return {
    selection: shapeMenu(endpoint, undefined).findIndex(
      (e) => e.id === "removeAbove",
    ),
  };
}

it.each([
  ["removeAbove", ["5", "7", "61", "319"]],
  ["fillBelow", ["5", "7", "-64", "64"]],
] as const)(
  "shows the inclusive bounds and confirms %s",
  async (op, bounds) => {
    const { menus, player, cases, session } = setup();
    const area = select(session, cellOf({ ...from, y: 64 }), to);
    ui.answers.push(...shapeAnswers(area, op), { selection: 0 });
    await menus.showShapeMenu(player);
    expect(ui.forms).toHaveLength(2);
    expect(ui.forms[1]?.message).toEqual({
      translate: BUILD_FORM[`${op}Body`],
      with: bounds,
    });
    expect(cases.chooseTerrain.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
      op,
    });
    expect(cases.confirmTerrain.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
    });
  },
);
it.each([
  ["Cancel", { selection: 1 }],
  ["closing the form", { canceled: true, cancelationReason: "UserClosed" }],
  ["an unanswered form", {}],
] as const)(
  "returns to aiming after %s without confirming",
  async (_, answer) => {
    const { menus, player, cases, session } = setup();
    ui.answers.push(removeAboveAnswer(), answer);
    await menus.showShapeMenu(player);
    expect(cases.confirmTerrain.execute).not.toHaveBeenCalled();
    expect(session.flow).toMatchObject({
      kind: "point1",
      start: { cell: from },
    });
  },
);

it.each(["removeAbove", "fillBelow"] as const)(
  "resumes aiming when %s confirmation fails to show",
  async (op) => {
    const { menus, player, cases, session } = setup();
    select(session, to, from);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      ui.answers.push(
        ...shapeAnswers(session.flow, op),
        Promise.reject(new Error("form unavailable")),
      );
      await menus.showShapeMenu(player);
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining("form unavailable"),
      );
      expect(cases.confirmTerrain.execute).not.toHaveBeenCalled();
      expect(session.flow).toEqual({
        kind: "point1",
        start: { dimensionId: overworld, cell: to, material: stone },
      });
    } finally {
      warn.mockRestore();
    }
  },
);

it("ignores a terrain answer after another confirmation replaces the flow", async () => {
  const { menus, player, cases, session } = setup();
  let close!: (answer: Answer) => void;
  ui.answers.push(
    removeAboveAnswer(),
    new Promise((resolve) => {
      close = resolve;
    }),
  );
  const pending = menus.showShapeMenu(player);
  await vi.waitFor(() => expect(ui.forms).toHaveLength(2));
  session.backToAiming();
  session.tapAir(to, OVERWORLD_RANGE);
  session.confirmLiveHeight();
  expect(
    session.chooseTerrain("removeAbove", () => OVERWORLD_RANGE),
  ).toBeUndefined();
  const replacement = session.flow;
  expect(replacement.kind).toBe("terrainConfirm");
  close({ selection: 0 });
  await pending;
  expect(cases.confirmTerrain.execute).not.toHaveBeenCalled();
  expect(session.flow).toBe(replacement);
});

it.each([true, false])(
  "dispatches New copy with history %s",
  async (history) => {
    const { session, menus, player, cases } = setup();
    enterPaste(session);
    const clipboard = session.clipboard;
    if (history) addHistory(session, endpoint.selection);
    ui.answers.push({
      selection: pasteMenu(false).findIndex(({ id }) => id === "newCopy"),
    });
    await menus.showPasteMenu(player);
    expect(cases.undo.execute).not.toHaveBeenCalled();
    expect(session.flow).toEqual({ kind: "idle" });
    expect(session.clipboard).toBe(clipboard);
    expect(session.confirmedBox).toBeUndefined();
  },
);
it("returns to aiming when Fill below confirmation is dismissed", async () => {
  const { menus, player, cases, session } = setup();
  ui.answers.push(
    {
      selection: shapeMenu(endpoint, undefined).findIndex(
        (e) => e.id === "fillBelow",
      ),
    },
    { canceled: true, cancelationReason: "UserClosed" },
  );
  await menus.showShapeMenu(player);
  expect(cases.confirmTerrain.execute).not.toHaveBeenCalled();
  expect(session.flow.kind).toBe("point1");
});

it("Cancel closes the paste menu and keeps paste aiming", async () => {
  const { session, menus, player } = setup();
  enterPaste(session);
  const flow = session.flow;
  ui.answers.push({ selection: 2 });
  await menus.showPasteMenu(player);
  expect(session.flow).toBe(flow);
});

it.each([
  { selection: 2 },
  { canceled: true },
  { cancelationReason: "UserClosed" },
])(
  "returns from the build submenu to the same root selection (%s)",
  async (answer) => {
    const { session, menus, player, cases, refresh } = setup();
    const initial = select(session, from, cellOf({ x: 4, y: 64, z: 0 }));
    const shown = { ...initial, rootShown: true } as const;
    ui.answers.push(
      ...shapeAnswers(initial, "buildShape"),
      answer,
      ...shapeAnswers(shown, "cut"),
    );
    await menus.showShapeMenu(player);
    expect(refresh.mock.calls).toEqual([
      [playerId, engine.tick],
      [playerId, engine.tick],
    ]);
    expect(ui.forms.map((form) => form.heading)).toEqual([
      { translate: BUILD_FORM.shapeTitle },
      { translate: BUILD_FORM.buildShapeTitle },
      { translate: BUILD_FORM.shapeTitle },
    ]);
    expect(ui.forms[2]?.buttons).toEqual(labels(shapeMenu(shown, undefined)));
    expect(cases.chooseBoxStep.execute).toHaveBeenCalledWith({
      playerId,
      kind: "cut",
    });
  },
);

it.each(["root", "build"] as const)(
  "ignores an off-level response from the %s form",
  async (level) => {
    const { session, menus, player, cases } = setup();
    if (level === "build")
      ui.answers.push(...shapeAnswers(endpoint, "buildShape"));
    let answer!: (value: Answer) => void;
    ui.answers.push(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const pending = menus.showShapeMenu(player);
    await vi.waitFor(() =>
      expect(ui.forms).toHaveLength(level === "build" ? 2 : 1),
    );
    vi.clearAllMocks();
    if (level === "root") session.openBuildMenu();
    else session.closeBuildMenu();
    answer({ selection: 0 });
    await pending;
    for (const action of Object.values(cases).filter(
      (action) => action !== cases.openSelectionMenu,
    ))
      expect(Object.values(action)[0]).not.toHaveBeenCalled();
  },
);

it.each([
  { answer: { selection: 0 }, contents: "passage" },
  { answer: { selection: 1 }, contents: "fillBelow" },
  { answer: { selection: 2 }, contents: "stepsOnly" },
  { answer: { selection: 3 }, contents: undefined },
  { answer: { canceled: true }, contents: undefined },
  { answer: {}, contents: undefined },
])(
  "dispatches the stair form and returns to aiming when it closes without a build",
  async ({ answer, contents }) => {
    const { session, menus, player, cases } = setup();
    select(session, from, { ...from, x: 2 });
    ui.answers.push(...shapeAnswers(session.flow, "stairs"));
    await menus.showShapeMenu(player);
    expect(cases.chooseStairs.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
      op: "stairs",
    });
    confirmStairContents(
      session,
      cellOf({ ...from, y: from.y + 2, z: from.z + 4 }),
    );
    let replacement: BuildFlow | undefined;
    if (contents)
      cases.confirmStairs.execute.mockImplementation(() => {
        session.confirmBox(endpoint.selection, endpoint.taps);
        replacement = session.flow;
      });
    ui.answers.push(answer);
    await menus.showStairContentsMenu(player);
    if (contents) {
      expect(cases.confirmStairs.execute).toHaveBeenCalledExactlyOnceWith({
        playerId,
        contents,
      });
      expect(session.flow).toBe(replacement);
    } else {
      expect(cases.confirmStairs.execute).not.toHaveBeenCalled();
      expect(session.flow).toMatchObject({
        kind: "point1",
        start: { cell: from },
      });
    }
  },
);

it.each([{ selection: 0 }, { selection: 1 }, { canceled: true }])(
  "shows the terrace count and routes its answer %o",
  async (answer) => {
    const { session, menus, player, cases } = setup();
    select(session, from, { ...from, x: 2 });
    ui.answers.push(...shapeAnswers(session.flow, "terrace"));
    await menus.showShapeMenu(player);
    confirmStairContents(session, cellOf({ ...from, y: from.y + 2, z: 4 }));
    let replacement: BuildFlow | undefined;
    cases.confirmTerrace.execute.mockImplementation(() => {
      session.confirmBox(endpoint.selection, endpoint.taps);
      replacement = session.flow;
    });
    ui.answers.push(answer);
    await menus.showTerraceMenu(player);
    if (answer.selection === 0) {
      expect(ui.forms[1]?.message).toEqual({
        translate: BUILD_FORM.terraceBody,
        with: ["57"],
      });
      expect(cases.confirmTerrace.execute).toHaveBeenCalledExactlyOnceWith({
        playerId,
      });
      expect(session.flow).toBe(replacement);
    } else {
      expect(cases.confirmTerrace.execute).not.toHaveBeenCalled();
      expect(session.flow).toMatchObject({
        kind: "point1",
        start: { cell: from },
      });
    }
  },
);

it("stops at the cancelled picker without loading a structure", async () => {
  const { menus, player, cases } = setup();
  ui.answers.push({ canceled: true, selection: 0 });
  await menus.showStructurePicker(player);
  expect(ui.forms).toHaveLength(1);
  expect(cases.loadStructure.execute).not.toHaveBeenCalled();
});

it("shows the announced name limit on every picker opening only after overflow", async () => {
  const normal = setup();
  await normal.menus.showStructurePicker(normal.player);
  expect(ui.forms[0]?.message).toBeUndefined();

  const overflow = setup(["house"], true);
  ui.answers.push({ selection: 0 }, { selection: 1 });
  await overflow.menus.showStructurePicker(overflow.player);
  await overflow.menus.showStructurePicker(overflow.player);
  const notice = { translate: BUILD_FORM.packsDropped, with: ["400"] };
  expect(ui.forms.map((form) => form.message)).toEqual([
    undefined,
    notice,
    { translate: BUILD_FORM.structurePackBody, with: ["house"] },
    notice,
    notice,
  ]);
});

it("loads a direct structure choice without typing", async () => {
  const { menus, player, cases } = setup();
  ui.answers.push({ selection: 1 });
  await menus.showStructurePicker(player);
  expect(cases.loadStructure.execute).toHaveBeenCalledWith({
    playerId,
    name: "world:b",
    typed: false,
  });
});
it.each([
  { canceled: true, formValues: ["ignored"] },
  { formValues: ["  "] },
  {},
])("ignores cancelled or empty typed names", async (answer) => {
  const { menus, player, cases } = setup();
  ui.answers.push({ selection: 2 }, answer);
  await menus.showStructurePicker(player);
  expect(ui.forms[1]?.message).toEqual({ translate: BUILD_FORM.typeNameLabel });
  expect(cases.loadStructure.execute).not.toHaveBeenCalled();
});

it("trims a typed structure name before loading", async () => {
  const { menus, player, cases } = setup();
  ui.answers.push({ selection: 2 }, { formValues: ["  house:c "] });
  await menus.showStructurePicker(player);
  expect(cases.loadStructure.execute).toHaveBeenCalledWith({
    playerId,
    name: "house:c",
    typed: true,
  });
});

it("opens a pack, goes Back and loads a pack row under the same lock", async () => {
  const { menus, player, cases } = setup(["house"]);
  ui.answers.push(
    { selection: 0 },
    { selection: 1 },
    { selection: 0 },
    { selection: 0 },
  );
  await menus.showStructurePicker(player);
  expect(ui.forms[2]?.buttons).toEqual(ui.forms[0]?.buttons);
  expect(cases.loadStructure.execute).toHaveBeenCalledExactlyOnceWith({
    playerId,
    name: "house:cabin",
    typed: false,
  });
  await menus.showStructurePicker(player);
  expect(ui.forms).toHaveLength(5);
});

it("reports an empty pack and returns to the first form", async () => {
  const { menus, player, feedback, cases } = setup(["empty"]);
  ui.answers.push({ selection: 0 }, { canceled: true });
  await menus.showStructurePicker(player);
  expect(feedback.messages).toEqual([{ message: "structureNotFound" }]);
  expect(ui.forms[1]?.buttons).toEqual(ui.forms[0]?.buttons);
  expect(cases.loadStructure.execute).not.toHaveBeenCalled();
  await menus.showStructurePicker(player);
  expect(ui.forms).toHaveLength(3);
});

it("closes the pack form and releases the lock for a same-named direct choice", async () => {
  const { menus, player, cases } = setup(["house"]);
  ui.answers.push({ selection: 0 }, { canceled: true, selection: 0 });
  await menus.showStructurePicker(player);
  expect(ui.forms).toHaveLength(2);
  expect(cases.loadStructure.execute).not.toHaveBeenCalled();
  ui.answers.push({ selection: 1 });
  await menus.showStructurePicker(player);
  expect(cases.loadStructure.execute).toHaveBeenCalledExactlyOnceWith({
    playerId,
    name: "house",
    typed: false,
  });
});

function setupPlacer() {
  const context = setup();
  context.session.loadStructure(
    borrowedClipboard({
      name: structureHandle("pack:a"),
      size: { x: 1, y: 2, z: 3 },
      front: "south",
      lift: 4,
    }),
    undefined,
  );
  return context;
}

it.each([
  ["Cancel", { selection: 5 }],
  ["dismissal", { canceled: true }],
] as const)(
  "closes the placer menu on %s and keeps aiming",
  async (_, answer) => {
    const { session, player, menus, cases } = setupPlacer();
    const clipboard = session.clipboard;
    // End pasting stops the loop if the form unexpectedly reopens.
    ui.answers.push(answer, { selection: 4 });
    await menus.showPasteMenu(player);
    expect(ui.forms).toHaveLength(1);
    expect(session.flow.kind).toBe("pasteAim");
    expect(session.clipboard).toEqual(clipboard);
    expect(session.clipboard?.placement).toMatchObject({ lift: 4 });
    expect(cases.liftPlacement.execute).not.toHaveBeenCalled();
    expect(cases.loadStructure.execute).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "reopens the placer after Rotate 90° with target %s",
  async (hasTarget) => {
    const { session, player, menus, cases } = setupPlacer();
    if (hasTarget)
      session.standPaste({
        dimensionId: overworld,
        cell: from,
        facing: "north",
      });
    ui.answers.push({ selection: hasTarget ? 1 : 0 }, { canceled: true });
    await menus.showPasteMenu(player);
    expect(cases.rotatePaste.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
    });
    expect(ui.forms).toHaveLength(2);
    for (const form of ui.forms) {
      expect(form.heading).toEqual({ translate: BUILD_FORM.placerTitle });
      expect(form.buttons).toEqual(labels(placerMenu(hasTarget)));
    }
  },
);

it("reopens with the raised lift and opens the picker under the same lock", async () => {
  const { player, menus, cases } = setupPlacer();
  ui.answers.push({ selection: 1 }, { selection: 3 }, { selection: 0 });
  await menus.showPasteMenu(player);
  expect(ui.forms).toHaveLength(3);
  for (const [index, lift] of ["4", "5"].entries()) {
    expect(ui.forms[index]?.heading).toEqual({
      translate: BUILD_FORM.placerTitle,
    });
    expect(ui.forms[index]?.message).toEqual({
      translate: BUILD_FORM.placerLift,
      with: [lift],
    });
  }
  expect(cases.loadStructure.execute).toHaveBeenCalledExactlyOnceWith({
    playerId,
    name: "house:a",
    typed: false,
  });
});

it("stops without changing lift when the player leaves during the placer form", async () => {
  const { player, menus, cases } = setupPlacer();
  ui.answers.push({ selection: 1 });
  const pending = menus.showPasteMenu(player);
  Object.assign(player, { isValid: false });
  await pending;
  expect(ui.forms).toHaveLength(1);
  expect(cases.liftPlacement.execute).not.toHaveBeenCalled();
});
