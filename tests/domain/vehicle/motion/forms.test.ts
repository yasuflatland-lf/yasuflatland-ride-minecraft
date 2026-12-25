import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ticks } from "../../../../src/domain/shared/ticks";
import {
  SUV_SPEC,
  SUV_TRANSFORMING,
} from "../../../../src/domain/vehicle/kinds/suv/spec";
import {
  climbInput,
  FORMS,
  type Form,
  type FormInput,
  type FormState,
  forgetTap,
  initialForm,
  isDry,
  isForm,
  stepForm,
  verticalImpulse,
  verticalSpeed,
} from "../../../../src/domain/vehicle/motion/forms";
import type { TransformingSpec } from "../../../../src/domain/vehicle/motion/transforming";
import { surfacePolicy } from "../../../../src/domain/vehicle/motion/water";
import { SPEC } from "../../../../src/domain/vehicle/spec";
import { shallowWaterDepth, waterDepth } from "../../../support/waterDepth";

type Step = Omit<FormInput, "tick">;
interface Frame {
  input: FormInput;
  before: FormState;
  after: FormState;
}

// A flying vehicle that sinks onto the ground skips landing (ADR 0034).
const NEXT: Record<Form, readonly Form[]> = {
  car: ["takeoff"],
  takeoff: ["hover"],
  hover: ["landing", "car"],
  landing: ["car"],
  submarine: ["hover", "car"],
};

function run(
  steps: readonly Step[],
  start = initialForm(),
  spec: TransformingSpec = SUV_TRANSFORMING,
): Frame[] {
  let state = start;
  return steps.map((step, tick) => {
    const input = { ...step, tick };
    const before = state;
    state = stepForm(state, input, spec);
    return { input, before, after: state };
  });
}

/** Jump is held only on the listed ticks; the vehicle is controlled and on the ground unless overridden. */
function taps(at: number[], length: number, over: Partial<Step> = {}): Step[] {
  return Array.from({ length }, (_, t) => ({
    jump: at.includes(t),
    controlled: true,
    onGround: true,
    waterDepth: 0,
    ...over,
  }));
}

const step = fc.record({
  jump: fc.boolean(),
  controlled: fc.boolean(),
  onGround: fc.boolean(),
  waterDepth: shallowWaterDepth,
});
const steps = fc.array(step, { maxLength: 300 });
const form = fc.constantFrom(...FORMS);

describe("stepForm (ADR 0021)", () => {
  it("only moves on in the cycle car -> takeoff -> hover -> (landing ->) car", async () => {
    await fc.assert(
      fc.property(form, steps, (m, seq) => {
        for (const f of run(seq, initialForm(m)))
          if (f.after.form !== f.before.form)
            expect(NEXT[f.before.form]).toContain(f.after.form);
      }),
    );
  });

  it("takes off only on a controlled Jump press that follows another press within doubleTapTicks", async () => {
    await fc.assert(
      fc.property(steps, (seq) => {
        const frames = run(seq);
        const press = (i: number) =>
          (frames[i]?.input.jump ?? false) &&
          !(frames[i - 1]?.input.jump ?? false);
        frames.forEach((f, t) => {
          if (f.before.form !== "car" || f.after.form !== "takeoff") return;
          expect(press(t)).toBe(true);
          expect(f.input.controlled).toBe(true);
          let earlier = false;
          for (let i = Math.max(0, t - SUV_SPEC.doubleTapTicks); i < t; i++)
            earlier ||= press(i);
          expect(earlier).toBe(true);
        });
      }),
    );
  });

  it("toggles on two presses 2 to doubleTapTicks ticks apart, but not on presses further apart", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 2, max: SUV_SPEC.doubleTapTicks }),
        (gap) => {
          expect(run(taps([0, gap], gap + 1)).at(-1)?.after.form).toBe(
            "takeoff",
          );
        },
      ),
    );
    await fc.assert(
      fc.property(
        fc.integer({ min: SUV_SPEC.doubleTapTicks + 1, max: 60 }),
        (gap) => {
          expect(run(taps([0, gap], gap + 1)).at(-1)?.after.form).toBe("car");
        },
      ),
    );
  });

  it("stays in takeoff for exactly takeoffTicks ticks, whatever the input", async () => {
    await fc.assert(
      fc.property(
        fc.array(step, {
          minLength: SUV_SPEC.takeoffTicks,
          maxLength: SUV_SPEC.takeoffTicks,
        }),
        (seq) => {
          const forms = run([...taps([0, 2], 3), ...seq]).map(
            (f) => f.after.form,
          );
          expect(forms.filter((m) => m === "takeoff")).toHaveLength(
            SUV_SPEC.takeoffTicks,
          );
          expect(forms.at(-1)).toBe("hover");
        },
      ),
    );
  });

  it("starts landing on the tick nothing controls a flying vehicle in the air", async () => {
    await fc.assert(
      fc.property(steps, (seq) => {
        for (const f of run(seq, initialForm("hover")))
          if (
            f.before.form === "hover" &&
            !f.input.controlled &&
            !f.input.onGround
          )
            expect(f.after.form).toBe("landing");
      }),
    );
  });

  it("returns to the ground on the tick a flying vehicle touches it (ADR 0034)", async () => {
    await fc.assert(
      fc.property(steps, (seq) => {
        for (const f of run(seq, initialForm("hover")))
          if (f.before.form === "hover")
            expect(f.after.form === "car").toBe(f.input.onGround);
      }),
    );
  });

  it("touches down exactly when the vehicle is on the ground while landing", async () => {
    await fc.assert(
      fc.property(steps, (seq) => {
        for (const f of run(seq, initialForm("landing")))
          if (f.before.form === "landing")
            expect(f.after.form === "car").toBe(f.input.onGround);
      }),
    );
  });

  it("forgets a pending tap whenever the form changes", async () => {
    await fc.assert(
      fc.property(form, steps, (m, seq) => {
        for (const f of run(seq, initialForm(m)))
          if (f.after.form !== f.before.form)
            expect(f.after.lastTap).toBeUndefined();
      }),
    );
  });

  it("a single tap before a driverless landing does not pair with the next tap on the ground", () => {
    const frames = run(
      [
        { jump: true, controlled: true, onGround: false, waterDepth: 0 },
        { jump: false, controlled: false, onGround: false, waterDepth: 0 },
        { jump: false, controlled: true, onGround: true, waterDepth: 0 },
        { jump: true, controlled: true, onGround: true, waterDepth: 0 },
      ],
      initialForm("hover"),
    );
    expect(frames.map((f) => f.after.form)).toEqual([
      "hover",
      "landing",
      "car",
      "car",
    ]);
  });

  it("a triple tap toggles only once", () => {
    expect(run(taps([0, 2, 4], 5)).map((f) => f.after.form)).toEqual([
      "car",
      "car",
      "takeoff",
      "takeoff",
      "takeoff",
    ]);
  });

  it("example: take off, fly, land, and touch down", () => {
    const forms = run([
      ...taps([0, 2], 3),
      ...taps([], SUV_SPEC.takeoffTicks, { onGround: false }),
      ...taps([], 10, { onGround: false }),
      ...taps([0, 2], 3, { onGround: false }),
      ...taps([], 1),
    ]).map((f) => f.after.form);
    expect(forms[2]).toBe("takeoff");
    expect(forms[2 + SUV_SPEC.takeoffTicks]).toBe("hover");
    expect(forms.at(-2)).toBe("landing");
    expect(forms.at(-1)).toBe("car");
  });
});

describe("isForm", () => {
  it("accepts exactly the declared forms", async () => {
    for (const m of FORMS) expect(isForm(m)).toBe(true);
    await fc.assert(
      fc.property(fc.anything(), (v) => {
        fc.pre(!(FORMS as readonly unknown[]).includes(v));
        expect(isForm(v)).toBe(false);
      }),
    );
  });
});

describe("climbInput (ADR 0032)", () => {
  const axis = fc.double({ min: -1, max: 1, noNaN: true });

  it("stays within -1 to 1", async () => {
    await fc.assert(
      fc.property(axis, axis, fc.boolean(), (x, y, jump) => {
        const c = climbInput({ moveX: x, moveY: y, jump });
        expect(c).toBeGreaterThanOrEqual(-1);
        expect(c).toBeLessThanOrEqual(1);
      }),
    );
  });

  it("climbs fully with Jump held and the stick centered or pushed forward", async () => {
    await fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (y) => {
        expect(climbInput({ moveX: 0, moveY: y, jump: true })).toBe(1);
      }),
    );
  });

  it("sinks with the stick pulled back past the dead zone and never climbs without Jump", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: -1, max: -SPEC.throttleDeadzone - 0.01, noNaN: true }),
        (y) => {
          expect(climbInput({ moveX: 0, moveY: y, jump: false })).toBeLessThan(
            0,
          );
        },
      ),
    );
    await fc.assert(
      fc.property(axis, axis, (x, y) => {
        expect(
          climbInput({ moveX: x, moveY: y, jump: false }),
        ).toBeLessThanOrEqual(0);
      }),
    );
  });

  it("is 0 without input", () => {
    expect(climbInput(undefined)).toBe(0);
  });
});

describe("verticalSpeed (ADR 0021, 0032)", () => {
  const climb = fc.double({ min: -1, max: 1, noNaN: true });

  it("never exceeds maxClimb up or down while flying", async () => {
    await fc.assert(
      fc.property(fc.double(), (c) => {
        expect(
          Math.abs(verticalSpeed("hover", c, SUV_TRANSFORMING)),
        ).toBeLessThanOrEqual(SUV_SPEC.maxClimb);
      }),
    );
  });

  it("follows the climb command while flying", async () => {
    await fc.assert(
      fc.property(climb, (c) => {
        expect(verticalSpeed("hover", c, SUV_TRANSFORMING)).toBeCloseTo(
          c * SUV_SPEC.maxClimb,
          12,
        );
      }),
    );
  });

  it("rises at takeoffClimb in takeoff, sinks at landingSink while landing, and is 0 on the ground", async () => {
    await fc.assert(
      fc.property(climb, (c) => {
        expect(verticalSpeed("takeoff", c, SUV_TRANSFORMING)).toBe(
          SUV_SPEC.takeoffClimb,
        );
        expect(verticalSpeed("landing", c, SUV_TRANSFORMING)).toBe(
          -SUV_SPEC.landingSink,
        );
        expect(verticalSpeed("car", c, SUV_TRANSFORMING)).toBe(0);
      }),
    );
  });

  it("holds altitude for a climb command that is not a finite number", () => {
    for (const v of [Number.NaN, Infinity, -Infinity])
      expect(verticalSpeed("hover", v, SUV_TRANSFORMING)).toBe(0);
  });
});

describe("verticalImpulse", () => {
  it("leaves the target vertical velocity after the engine's vertical drag", async () => {
    const v = fc.double({ min: -1, max: 1, noNaN: true });
    await fc.assert(
      fc.property(v, v, (target, vy) => {
        expect(
          (vy + verticalImpulse(target, vy, SUV_SPEC.flightVerticalDrag)) *
            SUV_SPEC.flightVerticalDrag,
        ).toBeCloseTo(target, 9);
      }),
    );
  });
});

const input = fc.record({
  tick: fc.nat(),
  jump: fc.boolean(),
  controlled: fc.boolean(),
  onGround: fc.boolean(),
  waterDepth: fc.oneof(waterDepth, fc.double()),
});
const stateFields = {
  formTicks: fc.nat(),
  jumpHeld: fc.boolean(),
  lastTap: fc.option(fc.nat(), { nil: undefined }),
};

describe("forgetTap", () => {
  const state = fc.record({ form: fc.constantFrom(...FORMS), ...stateFields });

  it("clears only the pending tap", async () => {
    await fc.assert(
      fc.property(state, (s) => {
        const expected = { ...s, lastTap: undefined };
        expect(forgetTap(Object.freeze(s))).toEqual(expected);
      }),
    );
  });

  it("prevents a tap from toggling flight on the next step", async () => {
    await fc.assert(
      fc.property(state, input, (s, i) => {
        const next = stepForm(forgetTap(s), i, SUV_TRANSFORMING);
        if (s.form === "car") expect(next.form).not.toBe("takeoff");
        if (s.form === "hover" && i.controlled)
          expect(next.form).not.toBe("landing");
      }),
    );
  });
});

function formAtDepth(depth: number, carHeight = SUV_TRANSFORMING.carHeight) {
  return stepForm(
    initialForm(),
    {
      tick: 0,
      waterDepth: depth,
      onGround: true,
      controlled: true,
      jump: false,
    },
    { ...SUV_TRANSFORMING, carHeight },
  ).form;
}

describe("submarine form transitions", () => {
  const submarine = fc.record({
    form: fc.constant<Form>("submarine"),
    ...stateFields,
  });

  it("detects submerged and dry depths, including non-finite values", async () => {
    await fc.assert(
      fc.property(fc.oneof(waterDepth, fc.double()), (depth) => {
        expect(formAtDepth(depth) === "submarine").toBe(
          depth >= SUV_SPEC.carHeight,
        );
        expect(isDry(depth)).toBe(!(depth > 0));
      }),
    );
    expect(isDry(Number.NaN)).toBe(true);
    expect(formAtDepth(SUV_SPEC.carHeight)).toBe("submarine");
    expect(formAtDepth(1)).toBe("car");
  });

  it("submergence wins over every other transition from every other form", async () => {
    await fc.assert(
      fc.property(
        input,
        fc.nat(),
        fc.boolean(),
        fc.option(fc.nat(), { nil: undefined }),
        fc.double({ min: SUV_SPEC.carHeight, noNaN: true }),
        (i, formTicks, jumpHeld, lastTap, waterDepth) => {
          for (const form of FORMS.filter((f) => f !== "submarine")) {
            expect(
              stepForm(
                { form, formTicks, jumpHeld, lastTap },
                { ...i, waterDepth },
                SUV_TRANSFORMING,
              ).form,
            ).toBe("submarine");
          }
        },
      ),
    );
  });

  it("breaches to hover exactly when dry, controlled, and Jump is held", async () => {
    await fc.assert(
      fc.property(submarine, input, (s, i) => {
        expect(stepForm(s, i, SUV_TRANSFORMING).form === "hover").toBe(
          !(i.waterDepth > 0) && i.controlled && i.jump,
        );
      }),
    );
  });

  it("returns to car on dry or shallow ground unless breaching to hover", async () => {
    await fc.assert(
      fc.property(submarine, input, (s, i) => {
        const dry = !(i.waterDepth > 0);
        const breach = dry && i.controlled && i.jump;
        expect(stepForm(s, i, SUV_TRANSFORMING).form === "car").toBe(
          !breach &&
            (dry || (i.onGround && !(i.waterDepth >= SUV_SPEC.carHeight))),
        );
      }),
    );
  });

  it("ignores every sequence of Jump taps between dry and submerged", async () => {
    const wetStep = fc.record({
      jump: fc.boolean(),
      controlled: fc.boolean(),
      onGround: fc.constant(false),
      waterDepth: fc.double({
        min: Number.MIN_VALUE,
        max: SUV_SPEC.carHeight - Number.EPSILON,
        noNaN: true,
      }),
    });
    await fc.assert(
      fc.property(fc.array(wetStep, { maxLength: 300 }), (seq) => {
        for (const frame of run(seq, initialForm("submarine"))) {
          expect(frame.after.form).toBe("submarine");
          expect(frame.after.lastTap).toBeUndefined();
        }
      }),
    );
  });

  it("is 0 in submarine form", async () => {
    await fc.assert(
      fc.property(fc.double(), (climb) => {
        expect(verticalSpeed("submarine", climb, SUV_TRANSFORMING)).toBe(0);
      }),
    );
  });
});

describe("per-kind transforming values", () => {
  it("first enters hover on the call after takeoffTicks is reached", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 60 }).map(ticks),
        (takeoffTicks) => {
          const spec = { ...SUV_TRANSFORMING, takeoffTicks };
          let state = initialForm("takeoff");
          const input = {
            tick: 0,
            jump: false,
            controlled: true,
            onGround: false,
            waterDepth: 0,
          };
          for (let tick = 1; tick <= takeoffTicks; tick++) {
            state = stepForm(state, { ...input, tick }, spec);
            expect(state.form).toBe("takeoff");
            expect(state.formTicks).toBe(tick);
          }
          expect(
            stepForm(state, { ...input, tick: takeoffTicks + 1 }, spec).form,
          ).toBe("hover");
        },
      ),
    );
  });

  it("uses the supplied body height as the submergence threshold", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 6, noNaN: true }),
        fc.double(),
        (carHeight, depth) => {
          expect(formAtDepth(depth, carHeight) === "submarine").toBe(
            depth >= carHeight,
          );
        },
      ),
    );
  });

  it("submerges in stepForm at the supplied body height", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0.5, max: 6, noNaN: true }),
        // Offsets around the threshold, with 0 so the boundary itself is hit.
        fc.oneof(fc.constant(0), fc.double({ min: -0.5, max: 1, noNaN: true })),
        (carHeight, offset) => {
          const spec = { ...SUV_TRANSFORMING, carHeight };
          const waterDepth = carHeight + offset;
          const next = stepForm(
            initialForm(),
            {
              tick: 0,
              jump: false,
              controlled: true,
              onGround: true,
              waterDepth,
            },
            spec,
          );
          expect(next.form === "submarine").toBe(waterDepth >= carHeight);
        },
      ),
    );
  });

  it("takes off on two presses within the supplied doubleTapTicks, and not further apart", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 40 }).map(ticks),
        fc.integer({ min: 2, max: 60 }),
        (doubleTapTicks, gap) => {
          const spec = { ...SUV_TRANSFORMING, doubleTapTicks };
          const last = run(taps([0, gap], gap + 1), initialForm(), spec).at(-1);
          expect(last?.after.form).toBe(
            gap <= doubleTapTicks ? "takeoff" : "car",
          );
        },
      ),
    );
  });

  it("bounds hover vertical speed by the supplied maxClimb", async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 0.05, max: 1, noNaN: true }),
        fc.double(),
        (maxClimb, climb) => {
          const spec = { ...SUV_TRANSFORMING, maxClimb };
          expect(
            Math.abs(verticalSpeed("hover", climb, spec)),
          ).toBeLessThanOrEqual(maxClimb);
        },
      ),
    );
  });
});

describe("surface water policy", () => {
  const wetTakeoffLimit = ticks(45);
  const spec: TransformingSpec = {
    ...SUV_TRANSFORMING,
    waterPolicy: surfacePolicy(wetTakeoffLimit),
  };
  const wet = fc.double({
    min: Number.MIN_VALUE,
    max: spec.carHeight,
    maxExcluded: true,
    noNaN: true,
  });

  it("never enters submarine under arbitrary input sequences", async () => {
    await fc.assert(
      fc.property(
        form,
        fc.array(
          fc.record({
            jump: fc.boolean(),
            controlled: fc.boolean(),
            onGround: fc.boolean(),
            waterDepth,
          }),
          { minLength: 1, maxLength: 300 },
        ),
        (start, seq) => {
          for (const frame of run(seq, initialForm(start), spec))
            expect(frame.after.form).not.toBe("submarine");
        },
      ),
    );
  });

  it("restores submarine states to car regardless of input", async () => {
    await fc.assert(
      fc.property(step, (input) => {
        expect(
          stepForm(initialForm("submarine"), { ...input, tick: 0 }, spec).form,
        ).toBe("car");
      }),
    );
  });

  it("lands hover and landing on water without ground contact", async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom<Form>("hover", "landing"),
        wet,
        fc.boolean(),
        (start, depth, controlled) => {
          expect(
            stepForm(
              initialForm(start),
              {
                tick: 0,
                jump: false,
                controlled,
                onGround: false,
                waterDepth: depth,
              },
              spec,
            ).form,
          ).toBe("car");
        },
      ),
    );
  });

  it("takes off on a double tap while floating without ground contact", async () => {
    await fc.assert(
      fc.property(wet, (depth) => {
        const frames = run(
          taps([0, 2], 3, { onGround: false, waterDepth: depth }),
          initialForm(),
          spec,
        );
        expect(frames[2]?.after.form).toBe("takeoff");
      }),
    );
  });

  it("returns to car at the wet takeoff limit unless the feet are dry", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: wetTakeoffLimit }),
        wet,
        fc.boolean(),
        fc.boolean(),
        (formTicks, depth, controlled, jump) => {
          const prev = { ...initialForm("takeoff"), formTicks, lastTap: 0 };
          const input = { tick: 1, jump, controlled, onGround: false };
          expect(
            stepForm(prev, { ...input, waterDepth: depth }, spec),
          ).toMatchObject({
            form: "car",
            formTicks: 1,
            lastTap: undefined,
          });
          expect(stepForm(prev, { ...input, waterDepth: 0 }, spec).form).toBe(
            "hover",
          );
        },
      ),
    );
  });

  it("enters hover after takeoffTicks at any non-submerged depth with the submerge policy", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: SUV_TRANSFORMING.takeoffTicks }),
        shallowWaterDepth,
        step,
        (formTicks, depth, input) => {
          const prev = { ...initialForm("takeoff"), formTicks };
          expect(
            stepForm(
              prev,
              { ...input, tick: 0, waterDepth: depth },
              SUV_TRANSFORMING,
            ).form,
          ).toBe("hover");
        },
      ),
    );
  });

  it("holds takeoff past takeoffTicks until the feet are dry", async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: spec.takeoffTicks, max: wetTakeoffLimit - 1 }),
        wet,
        fc.boolean(),
        (formTicks, depth, controlled) => {
          const prev = { ...initialForm("takeoff"), formTicks };
          const input = { tick: 0, jump: false, controlled, onGround: false };
          expect(
            stepForm(prev, { ...input, waterDepth: depth }, spec).form,
          ).toBe("takeoff");
          expect(stepForm(prev, { ...input, waterDepth: 0 }, spec).form).toBe(
            "hover",
          );
        },
      ),
    );
  });
});
