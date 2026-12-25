import type { Player, RawMessage } from "@minecraft/server";
import * as fc from "fast-check";
import { beforeEach, expect, it, vi } from "vitest";
import { MenuChoices } from "../../../src/application/build/menuChoices";
import { blockStateOf } from "../../../src/domain/build/blockState";
import { cellBox } from "../../../src/domain/build/box";
import { borrowedClipboard } from "../../../src/domain/build/clipboard/clipboard";
import {
  buildMenu,
  contentsMenu,
  openBuildMenu,
  pasteMenu,
  shapeMenu,
  utilityMenu,
} from "../../../src/domain/build/flow/menu";
import type { BuildFlow } from "../../../src/domain/build/flow/state";
import { selectionOf } from "../../../src/domain/build/selection";
import type { BuildSession } from "../../../src/domain/build/session";
import { structureHandle } from "../../../src/domain/build/structure/handle";
import type { Cell } from "../../../src/domain/shared/cells";
import { cellOf } from "../../../src/domain/shared/cells";
import { asPlayerId } from "../../../src/domain/shared/ids";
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
  to,
} from "../../application/build/fakes/menuChoices";
import { OVERWORLD_RANGE } from "../../helpers/buildHeightRange";
import {
  holdClipboard,
  structureClipboard,
} from "../../support/buildClipboard";
import {
  confirmStairContents,
  holdClipboard as copyToClipboard,
  enterHeightStep,
  selectBetween,
  startAt,
} from "../../support/buildSession";
import { playerId, stone } from "../../support/buildValues";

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
    constructor() {
      forms.push(this);
    }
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
      return answers.shift() ?? {};
    }
  }
  return { answers, forms, Form };
});
const engine = vi.hoisted(() => ({ tick: 17 }));
vi.mock("@minecraft/server", () => ({
  system: {
    get currentTick() {
      return engine.tick;
    },
  },
}));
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

const cell = fc
  .record({
    x: fc.integer({ min: -20, max: 20 }),
    y: fc.integer({ min: 0, max: 319 }),
    z: fc.integer({ min: -20, max: 20 }),
  })
  .map(cellOf);
function setup(packs: string[] = [], dropped = false) {
  const repo = new FakeSessions();
  const session = repo.getOrCreate(playerId);
  select(session);
  const world = new FakeWorld();
  const cases = menuCasesFor(repo, world);
  const refresh = vi.fn();
  const feedback = new FakeFeedback();
  const choices = new MenuChoices(repo, cases, {
    blocks: world,
    feedback,
    refresh,
  });
  const player = {
    id: playerId,
    isValid: true,
  } as unknown as Player;
  const menus = new BedrockBuildMenus(
    repo,
    choices,
    world,
    {
      firstStep: () => ({
        dropped,
        packs,
        typed: [],
        direct: [
          {
            name: structureHandle(packs.length ? "house" : "house:a"),
            size: { x: 2, y: 3, z: 4 },
          },
          { name: structureHandle("world:b"), size: { x: 64, y: 384, z: 64 } },
        ],
      }),
      rowsOf: (pack) =>
        pack === "empty"
          ? []
          : [
              {
                name: structureHandle("house:cabin"),
                size: { x: 3, y: 4, z: 5 },
              },
            ],
    },
    feedback,
  );
  return { repo, world, session, cases, player, menus, refresh, feedback };
}
function shapeAnswers(flow: BuildFlow, id: string): Answer[] {
  const root = shapeMenu(flow);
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

const labels = (entries: { id: string }[]) =>
  entries.map(({ id }) => ({
    translate: BUILD_FORM[id as keyof typeof BUILD_FORM],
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

it("accepts a line menu response after opening clears the undo target", async () => {
  const { session, menus, player, cases } = setup();
  const line = select(session, from, cellOf({ ...from, x: 4 }));
  ui.answers.push({
    selection: shapeMenu(line).findIndex((entry) => entry.id === "cancel"),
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
    const firstButtons = [
      { translate: "yasu_build.form.fill" },
      { translate: BUILD_FORM.cut },
      { translate: BUILD_FORM.buildShape },
      { translate: BUILD_FORM.removeAbove },
      { translate: BUILD_FORM.fillBelow },
      { translate: BUILD_FORM.copy },
      { translate: BUILD_FORM.cancel },
    ];
    expect(ui.forms[0]?.buttons).toEqual(firstButtons);
    expect(ui.forms[2]?.buttons).toEqual([
      { translate: BUILD_FORM.adjustHeight },
      ...firstButtons,
    ]);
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

it("rebuilds shape and roof entries from the live flow, including empty models", async () => {
  await fc.assert(
    fc.property(cell, cell, async (a, b) => {
      const { session, menus, player } = setup();
      for (const setupFlow of [
        () => session.clearSelection(),
        () => {
          session.clearSelection();
          startAt(session, {
            dimensionId: overworld,
            cell: a,
            material: stone,
          });
        },
        () => select(session, a, b),
        () => {
          select(session, a, cellOf({ ...a, x: a.x + 1, z: a.z + 1 }));
          enterHeightStep(session, "hip");
        },
        () => enterPaste(session),
      ]) {
        setupFlow();
        const flow = session.flow;
        for (const [model, show] of [
          [shapeMenu(flow), () => menus.showShapeMenu(player)],
          [contentsMenu(flow), () => menus.showContentsMenu(player)],
        ] as const) {
          ui.forms.length = 0;
          await show();
          expect(ui.forms).toHaveLength(model.length ? 1 : 0);
          if (model.length) expect(ui.forms[0]?.buttons).toEqual(labels(model));
        }
      }
    }),
  );
});

it("shows exactly the applicable utility entries", async () => {
  await fc.assert(
    fc.property(
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      fc.boolean(),
      async (confirmed, clipboard, history, aiming) => {
        const { session, menus, player } = setup();
        session.clearSelection();
        const box = cellBox(from, to);
        if (confirmed) session.confirmBox(selectionOf(overworld, box, stone));
        if (clipboard)
          holdClipboard(
            session,
            structureClipboard(box, () => stone),
          );
        if (history)
          session.finishEdit(
            {
              dimensionId: overworld,
              changes: [{ cell: from, before: stone, after: stone }],
            },
            "undoable",
          );
        if (aiming)
          startAt(session, {
            dimensionId: overworld,
            cell: from,
            material: stone,
          });
        ui.forms.length = 0;
        await menus.showUtilityMenu(player);
        const entries = utilityMenu(session);
        expect(ui.forms).toHaveLength(entries.length ? 1 : 0);
        if (entries.length)
          expect(ui.forms[0]?.buttons).toEqual(labels(entries));
      },
    ),
  );
});

it("offers Fill directly on a line without opening the build submenu", async () => {
  const { session, menus, player, cases } = setup();
  select(session, from, { ...from, x: 4 });
  ui.answers.push(...shapeAnswers(session.flow, "fill"));
  await menus.showShapeMenu(player);
  expect(ui.forms).toHaveLength(1);
  expect(ui.forms[0]?.buttons[0]).toEqual({
    translate: "yasu_build.form.fill",
  });
  expect(cases.confirmShape.execute).toHaveBeenCalledExactlyOnceWith({
    playerId,
    style: "fill",
  });
});

it.each(["gable", "hip"] as const)(
  "chooses %s and leaves height aiming active",
  async (kind) => {
    const { menus, player, cases } = setup();
    ui.answers.push(...shapeAnswers(endpoint, kind));
    await menus.showShapeMenu(player);
    expect(cases.chooseHeighted.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
      kind,
    });
    expect(ui.forms).toHaveLength(2);
  },
);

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
    labels(shapeMenu(endpoint)),
    labels(shapeMenu(shownEndpoint)),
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

it("holds one lock across nested forms, allows other players, and releases on dismissal", async () => {
  const { repo, session, menus, player } = setup();
  select(session);
  let close!: (answer: Answer) => void;
  ui.answers.push(
    ...shapeAnswers(endpoint, "cylinder"),
    new Promise((resolve) => {
      close = resolve;
    }),
  );
  const pending = menus.showShapeMenu(player);
  await vi.waitFor(() => expect(ui.forms).toHaveLength(3));
  await menus.showShapeMenu(player);
  await menus.showContentsMenu(player);
  expect(ui.forms).toHaveLength(3);
  const other = { id: "other", isValid: true } as Player;
  select(repo.getOrCreate(asPlayerId(other.id)));
  await menus.showShapeMenu(other);
  expect(ui.forms).toHaveLength(4);
  close({ canceled: true });
  await pending;
  select(session);
  await menus.showShapeMenu(player);
  expect(ui.forms).toHaveLength(5);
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
  "releases on error and warns only for valid players (%s)",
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
    Object.assign(player, { isValid: true });
    await menus.showShapeMenu(player);
    expect(ui.forms).toHaveLength(2);
    warn.mockRestore();
  },
);

it.each(["gable", "hip"] as const)(
  "opens locked stair %s contents under the roof title",
  async (kind) => {
    const { session, menus, player, cases } = setup();
    select(
      session,
      from,
      to,
      blockStateOf("minecraft:oak_stairs", {
        weirdo_direction: 0,
        upside_down_bit: false,
      }),
    );
    ui.answers.push(...shapeAnswers(session.flow, kind), { selection: 1 });
    await menus.showShapeMenu(player);
    expect(ui.forms).toHaveLength(3);
    expect(ui.forms[2]?.heading).toEqual({ translate: BUILD_FORM.roofTitle });
    expect(ui.forms[2]?.buttons).toEqual(labels(contentsMenu(session.flow)));
    expect(cases.confirmHeighted.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
      fill: "hollow",
    });
  },
);

it.each([
  { kind: "cylinder", y: from.y },
  { kind: "cube", y: from.y },
  { kind: "cylinder", y: 71 },
  { kind: "cube", y: 71 },
] as const)(
  "opens locked $kind contents directly at y=$y",
  async ({ kind, y }) => {
    const { session, menus, player, cases } = setup();
    select(session, from, cellOf({ ...to, y }));
    ui.answers.push(...shapeAnswers(session.flow, kind), {
      selection: 2,
    });
    await menus.showShapeMenu(player);
    expect(cases.chooseHeighted.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
      kind,
    });
    expect(ui.forms).toHaveLength(3);
    expect(ui.forms[2]?.heading).toEqual({ translate: BUILD_FORM.solidTitle });
    expect(ui.forms[2]?.buttons).toEqual(labels(contentsMenu(session.flow)));
    expect(cases.confirmHeighted.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
      fill: "tube",
    });
    expect(session.flow).toMatchObject({
      heightLocked: true,
      liveHeight: y - from.y + 1,
    });
  },
);

it.each([from.y, 71])(
  "opens locked sphere contents directly with top y=%s",
  async (y) => {
    const { session, menus, player, cases } = setup();
    select(session, from, cellOf({ ...to, y }));
    ui.answers.push(...shapeAnswers(session.flow, "sphere"), { selection: 1 });
    await menus.showShapeMenu(player);
    expect(cases.chooseHeighted.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
      kind: "sphere",
    });
    expect(ui.forms).toHaveLength(3);
    expect(ui.forms[2]?.buttons).toEqual(labels(contentsMenu(session.flow)));
    expect(cases.confirmHeighted.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
      fill: "hollow",
    });
  },
);

it("labels End pasting and applies the form response", async () => {
  const { session, menus, player } = setup();
  enterPaste(session);
  ui.answers.push({
    selection: pasteMenu().findIndex((entry) => entry.id === "endPaste"),
  });
  await menus.showPasteMenu(player);
  expect(ui.forms[0]?.buttons).toContainEqual({
    translate: BUILD_FORM.endPaste,
  });
  expect(session.flow.kind).toBe("idle");
});

it.each(["copy", "cut"] as const)(
  "enters paste aiming directly with %s",
  async (kind) => {
    const { menus, player, session } = setup();
    ui.answers.push({
      selection: shapeMenu(endpoint).findIndex((e) => e.id === kind),
    });
    await menus.showShapeMenu(player);
    expect(session.flow.kind).toBe("pasteAim");
    expect(ui.forms).toHaveLength(1);
  },
);

function removeAboveAnswer() {
  return {
    selection: shapeMenu(endpoint).findIndex((e) => e.id === "removeAbove"),
  };
}

it.each([320, 128, 256, 512])(
  "shows the dimension top for Remove above with exclusive ceiling %i",
  async (ceiling) => {
    const { menus, player, cases, session, world } = setup();
    world.heightRanges.set(overworld, { minY: 0, maxY: ceiling - 1 });
    const area = select(
      session,
      cellOf({ x: 0, y: 64, z: 0 }),
      cellOf({ x: 4, y: 60, z: 6 }),
      stone,
      { minY: 0, maxY: ceiling - 1 },
    );
    ui.answers.push(
      {
        selection: shapeMenu(area).findIndex((e) => e.id === "removeAbove"),
      },
      { selection: 0 },
    );
    await menus.showShapeMenu(player);
    expect(cases.chooseTerrain.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
      op: "removeAbove",
    });
    expect(ui.forms).toHaveLength(2);
    expect(ui.forms[1]?.heading).toEqual({
      translate: BUILD_FORM.removeAboveTitle,
    });
    expect(ui.forms[1]?.message).toEqual({
      translate: BUILD_FORM.removeAboveBody,
      with: ["5", "7", "61", String(ceiling - 1)],
    });
    expect(ui.forms[1]?.buttons).toEqual([
      { translate: BUILD_FORM.confirm },
      { translate: BUILD_FORM.cancel },
    ]);
    expect(cases.confirmTerrain.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
    });
  },
);

it.each([
  [320, OVERWORLD_RANGE.maxY],
  [512, 511],
  [128, 127],
  [256, 255],
])(
  "confirms without a form for ceiling %i and floor %i",
  async (ceiling, floor) => {
    const { menus, player, cases, session, world } = setup();
    world.heightRanges.set(overworld, { minY: 0, maxY: ceiling - 1 });
    select(
      session,
      cellOf({ ...from, y: floor }),
      cellOf({ ...to, y: floor }),
      stone,
      { minY: 0, maxY: ceiling - 1 },
    );
    ui.answers.push(removeAboveAnswer());
    await menus.showShapeMenu(player);
    expect(ui.forms).toHaveLength(1);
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
  "resumes aiming and releases the lock when %s confirmation fails to show",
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
      await menus.showUtilityMenu(player);
      expect(ui.forms).toHaveLength(3);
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
  expect(session.chooseTerrain("removeAbove")).toBeUndefined();
  const replacement = session.flow;
  expect(replacement.kind).toBe("terrainConfirm");
  close({ selection: 0 });
  await pending;
  expect(cases.confirmTerrain.execute).not.toHaveBeenCalled();
  expect(session.flow).toBe(replacement);
});

it("opens no confirmation when the area is too large", async () => {
  const { menus, player, cases, session } = setup();
  const area = select(session, from, cellOf({ x: 32, y: 60, z: 0 }));
  ui.answers.push({
    selection: shapeMenu(area).findIndex((e) => e.id === "removeAbove"),
  });
  await menus.showShapeMenu(player);
  expect(ui.forms).toHaveLength(1);
  const { freshEnd: _, ...shown } = area;
  expect(session.flow).toEqual({ ...shown, rootShown: true });
  expect(cases.confirmTerrain.execute).not.toHaveBeenCalled();
});

it("labels New copy and dispatches it through the paste menu with or without history", async () => {
  await fc.assert(
    fc.property(fc.boolean(), async (history) => {
      ui.forms.length = 0;
      const { session, menus, player, cases } = setup();
      session.completeCopy(
        selectionOf(overworld, cellBox(from, from), stone),
        structureClipboard(cellBox(from, from), () => stone),
      );
      const clipboard = session.clipboard;
      if (history)
        session.finishEdit(
          {
            dimensionId: overworld,
            changes: [{ cell: from, before: stone, after: stone }],
          },
          "undoable",
        );
      expect(cases.undo.execute).not.toHaveBeenCalled();
      const index = 0;
      ui.answers.push({ selection: index });
      await menus.showPasteMenu(player);
      expect(ui.forms[0]?.buttons).toEqual([
        { translate: BUILD_FORM.newCopy },
        { translate: BUILD_FORM.endPaste },
        { translate: BUILD_FORM.cancel },
      ]);
      expect(session.flow).toEqual({ kind: "idle" });
      expect(session.clipboard).toBe(clipboard);
      expect(session.confirmedBox).toBeUndefined();
    }),
  );
});

it.each([
  [-64, 320, 64],
  [-64, 320, OVERWORLD_RANGE.maxY],
  [0, 128, 64],
  [0, 256, 64],
  [-32, 256, 64],
])(
  "shows Fill below's dimension bottom %i, ceiling %i and inclusive top %i",
  async (bottom, ceiling, y) => {
    const { menus, player, cases, session, world } = setup();
    world.heightRanges.set(overworld, { minY: bottom, maxY: ceiling - 1 });
    const area = select(
      session,
      cellOf({ x: 0, y, z: 0 }),
      cellOf({ x: 4, y: 60, z: 6 }),
      stone,
      { minY: bottom, maxY: ceiling - 1 },
    );
    ui.answers.push(
      { selection: shapeMenu(area).findIndex((e) => e.id === "fillBelow") },
      { selection: 0 },
    );
    await menus.showShapeMenu(player);
    expect(ui.forms).toHaveLength(2);
    expect(ui.forms[1]?.heading).toEqual({
      translate: BUILD_FORM.fillBelowTitle,
    });
    expect(ui.forms[1]?.message).toEqual({
      translate: BUILD_FORM.fillBelowBody,
      with: ["5", "7", String(bottom), String(y)],
    });
    expect(cases.chooseTerrain.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
      op: "fillBelow",
    });
    expect(cases.confirmTerrain.execute).toHaveBeenCalledExactlyOnceWith({
      playerId,
    });
  },
);

it("routes a sideways box directly to contents", async () => {
  const { session, menus, player, cases } = setup();
  select(session, from, cellOf({ ...to, y: 64 }));
  ui.answers.push(...shapeAnswers(session.flow, "sideCylinder"), {
    selection: 2,
  });
  await menus.showShapeMenu(player);
  expect(cases.chooseSideCylinder.execute).toHaveBeenCalledExactlyOnceWith({
    playerId,
  });
  expect(session.flow).toMatchObject({
    heightedKind: "sideCylinderX",
    heightLocked: true,
    liveHeight: 5,
  });
  expect(ui.forms).toHaveLength(3);
  expect(ui.forms[2]?.buttons).toEqual(labels(contentsMenu(session.flow)));
  expect(cases.confirmHeighted.execute).toHaveBeenCalledExactlyOnceWith({
    playerId,
    fill: "tube",
  });
});

it("returns to aiming when Fill below confirmation is dismissed", async () => {
  const { menus, player, cases, session } = setup();
  ui.answers.push(
    {
      selection: shapeMenu(endpoint).findIndex((e) => e.id === "fillBelow"),
    },
    { canceled: true, cancelationReason: "UserClosed" },
  );
  await menus.showShapeMenu(player);
  expect(cases.confirmTerrain.execute).not.toHaveBeenCalled();
  expect(session.flow.kind).toBe("point1");
});

it("opens one-layer sideways cylinder contents directly", async () => {
  const { session, menus, player, cases } = setup();
  ui.answers.push(...shapeAnswers(session.flow, "sideCylinder"), {
    selection: 0,
  });
  await menus.showShapeMenu(player);
  expect(session.flow).toMatchObject({
    heightedKind: "sideCylinderX",
    heightLocked: true,
    liveHeight: 1,
  });
  expect(ui.forms).toHaveLength(3);
  expect(ui.forms[2]?.buttons).toEqual(labels(contentsMenu(session.flow)));
  expect(cases.confirmHeighted.execute).toHaveBeenCalledExactlyOnceWith({
    playerId,
    fill: "fill",
  });
});

it("Cancel closes the paste menu and keeps paste aiming", async () => {
  const { session, menus, player } = setup();
  enterPaste(session);
  const flow = session.flow;
  ui.answers.push({ selection: 2 });
  await menus.showPasteMenu(player);
  expect(ui.forms[0]?.buttons).toEqual(
    labels([{ id: "newCopy" }, { id: "endPaste" }, { id: "cancel" }]),
  );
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
    expect(ui.forms[2]?.buttons).toEqual(labels(shapeMenu(shown)));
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

it("holds the lock through submenu dismissal and the reopened root", async () => {
  const { menus, session, player } = setup();
  let dismiss!: (value: Answer) => void;
  let finish!: (value: Answer) => void;
  ui.answers.push(
    ...shapeAnswers(endpoint, "buildShape"),
    new Promise((resolve) => {
      dismiss = resolve;
    }),
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const pending = menus.showShapeMenu(player);
  await vi.waitFor(() => expect(ui.forms).toHaveLength(2));
  expect(session.flow).toEqual(openBuildMenu(shownEndpoint));
  await menus.showShapeMenu(player);
  expect(ui.forms).toHaveLength(2);
  dismiss({ canceled: true });
  await vi.waitFor(() => expect(ui.forms).toHaveLength(3));
  expect(session.flow).toEqual(shownEndpoint);
  await menus.showShapeMenu(player);
  expect(ui.forms).toHaveLength(3);
  finish({ canceled: true });
  await pending;
  expect(session.flow).toEqual(shownEndpoint);
});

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
    expect(ui.forms[1]?.heading).toEqual({
      translate: BUILD_FORM.stairContentsTitle,
    });
    expect(ui.forms[1]?.buttons).toEqual([
      { translate: BUILD_FORM.stairPassage },
      { translate: BUILD_FORM.stairFillBelow },
      { translate: BUILD_FORM.stepsOnly },
      { translate: BUILD_FORM.cancel },
    ]);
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
    expect(ui.forms[1]).toMatchObject({
      heading: { translate: BUILD_FORM.terraceTitle },
      message: { translate: BUILD_FORM.terraceBody, with: ["57"] },
      buttons: [
        { translate: BUILD_FORM.confirm },
        { translate: BUILD_FORM.cancel },
      ],
    });
    if (answer.selection === 0) {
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

it("lists raw names and sizes before manual entry and loads the selected name", async () => {
  const { menus, player, cases } = setup();
  ui.answers.push({ selection: 1 });
  await menus.showStructurePicker(player);
  expect(ui.forms[0]?.heading).toEqual({
    translate: BUILD_FORM.pickStructureTitle,
  });
  expect(ui.forms[0]?.buttons).toEqual([
    { text: "house:a  2x3x4" },
    { text: "world:b  64x384x64" },
    { translate: BUILD_FORM.typeName },
  ]);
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
it("holds the shared lock through text entry", async () => {
  const { menus, player, cases } = setup();
  let submit: (answer: Answer) => void = () => {};
  ui.answers.push(
    { selection: 2 },
    new Promise<Answer>((resolve) => {
      submit = resolve;
    }),
  );
  const pending = menus.showStructurePicker(player);
  await vi.waitFor(() => expect(ui.forms).toHaveLength(2));
  await menus.showShapeMenu(player);
  expect(ui.forms).toHaveLength(2);
  submit({ formValues: ["  house:c "] });
  await pending;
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
  expect(ui.forms[0]?.buttons[0]).toEqual({
    translate: BUILD_FORM.structurePack,
    with: ["house"],
  });
  expect(ui.forms[1]).toMatchObject({
    heading: { translate: BUILD_FORM.pickStructureTitle },
    message: { translate: BUILD_FORM.structurePackBody, with: ["house"] },
    buttons: [{ text: "house:cabin  3x4x5" }, { translate: BUILD_FORM.back }],
  });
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
  );
  return context;
}

it.each([
  ["Cancel", { selection: 4 }],
  ["dismissal", { canceled: true }],
] as const)(
  "closes the placer menu on %s and keeps aiming",
  async (_, answer) => {
    const { session, player, menus, cases } = setupPlacer();
    const clipboard = session.clipboard;
    // End pasting stops the loop if the form unexpectedly reopens.
    ui.answers.push(answer, { selection: 3 });
    await menus.showPasteMenu(player);
    expect(ui.forms).toHaveLength(1);
    expect(session.flow.kind).toBe("pasteAim");
    expect(session.clipboard).toEqual(clipboard);
    expect(session.clipboard?.placement).toMatchObject({ lift: 4 });
    expect(cases.liftPlacement.execute).not.toHaveBeenCalled();
    expect(cases.loadStructure.execute).not.toHaveBeenCalled();
  },
);

it("reopens with the raised lift and opens the picker under the same lock", async () => {
  const { player, menus, cases } = setupPlacer();
  ui.answers.push({ selection: 0 }, { selection: 2 }, { selection: 0 });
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
    expect(ui.forms[index]?.buttons).toEqual(
      labels(
        ["raise", "lower", "chooseStructure", "endPaste", "cancel"].map(
          (id) => ({ id }),
        ),
      ),
    );
  }
  expect(cases.loadStructure.execute).toHaveBeenCalledExactlyOnceWith({
    playerId,
    name: "house:a",
    typed: false,
  });
});

it("stops without changing lift when the player leaves during the placer form", async () => {
  const { player, menus, cases } = setupPlacer();
  ui.answers.push({ selection: 0 });
  const pending = menus.showPasteMenu(player);
  Object.assign(player, { isValid: false });
  await pending;
  expect(ui.forms).toHaveLength(1);
  expect(cases.liftPlacement.execute).not.toHaveBeenCalled();
});
