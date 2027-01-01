import { describe, expect, it } from "vitest";
import { buildPhaseStep } from "@/contracts/phase.fixture";
import { buildDecision, buildNote } from "@/contracts/room-protocol.fixture";
import { decidedOutcomeOf } from "./decided-outcome";

type Input = Parameters<typeof decidedOutcomeOf>[0];

const input: Input = {
  phase: buildPhaseStep(5, 3),
  decision: buildDecision({ phase: 3, noteId: "idea" }),
  notes: [buildNote({ id: "idea", content: "決めた案" })],
  issue: "課題",
  hmw: "問い",
  freeBoardRoom: false,
  startPhase: 1,
  memberCount: 3,
};

describe("decidedOutcomeOf", () => {
  it("流れに沿って決めた部屋は、課題・問い・アイデアの 3 つで組み立てる", () => {
    expect(decidedOutcomeOf(input)).toEqual({
      issue: "課題",
      hmw: "問い",
      idea: "決めた案",
    });
  });

  it.each([
    ["アイデアを決めていない", { decision: null }],
    [
      "決めたのがアイデアでない",
      { decision: buildDecision({ phase: 1, noteId: "idea" }) },
    ],
    ["決めた付箋がまだ届いていない", { notes: [] }],
    ["課題が届いていない", { issue: null }],
    ["問いが届いていない", { hmw: null }],
  ] satisfies [string, Partial<Input>][])(
    "%s間は、成果を出さない",
    (_name, overrides) => {
      expect(decidedOutcomeOf({ ...input, ...overrides })).toBeNull();
    },
  );

  it.each([
    ["フリーボードから進んだ部屋", { freeBoardRoom: true }],
    ["フリーボード", { phase: { kind: "free" } }],
    ["アイデアから始めた部屋", { startPhase: 3 }],
  ] satisfies [string, Partial<Input>][])(
    "%sは、アイデアだけで組み立てる",
    (_name, overrides) => {
      expect(decidedOutcomeOf({ ...input, ...overrides })).toEqual({
        issue: null,
        hmw: null,
        idea: "決めた案",
      });
    },
  );

  it("自由に並べたルームは、決めていない課題・問いを空けたまま組み立てる", () => {
    expect(
      decidedOutcomeOf({
        ...input,
        phase: { kind: "step", phase: 3, step: 2, stepKind: "decide" },
        issue: null,
      }),
    ).toEqual({ issue: null, hmw: "問い", idea: "決めた案" });
  });

  it("参加者が 1 人なら、1 人で決めた成果にする", () => {
    expect(decidedOutcomeOf({ ...input, memberCount: 1 })?.solo).toBe(true);
    expect(
      decidedOutcomeOf({ ...input, memberCount: 1, freeBoardRoom: true }),
    ).toEqual({ issue: null, hmw: null, idea: "決めた案", solo: true });
  });
});
