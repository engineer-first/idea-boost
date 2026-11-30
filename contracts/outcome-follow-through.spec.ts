import { describe, expect, it } from "vitest";
import {
  EMPTY_FOLLOW_THROUGH_PLAN,
  FOLLOW_THROUGH_ASSUMPTIONS_MAX,
  FOLLOW_THROUGH_BODY_MAX,
  FOLLOW_THROUGH_DRAFT_MAX,
  FOLLOW_THROUGH_PANELS_MAX,
  FOLLOW_THROUGH_PREMORTEM_MAX,
  FOLLOW_THROUGH_STEPS_MAX,
  FOLLOW_THROUGH_TEXT_MAX,
  FollowThroughResponseSchema,
  FollowThroughUpdateSchema,
  readFollowThroughPlan,
} from "./outcome-follow-through";

const step = {
  id: "8b0d5a9e-5f43-4f1f-9d0a-2f7f5d1e2a11",
  owner: "山田",
  action: "5人に最近の困りごとを聞く",
  due: "2026-12-07",
  status: "planned",
};

describe("次の一歩の更新", () => {
  it("区画ごとに版を付けて更新できる", () => {
    for (const value of [
      { section: "steps", revision: 0, value: [step] },
      { section: "steps", revision: 2, value: [] },
      {
        section: "hypothesis",
        revision: 1,
        value: {
          who: "初めて来た学生",
          problem: "席が見つからない",
          method: "空席マップ",
          alternative: "歩いて探す",
          difference: "着く前に分かる",
        },
      },
      {
        section: "test-card",
        revision: 0,
        value: {
          assumption: "学生は着く前に空席を確かめたい",
          method: "interview-five",
          measure: "最近席を探した話の中で困った回数",
          threshold: "5人中3人",
        },
      },
      {
        section: "learning",
        revision: 0,
        value: { observation: "", insight: "", decision: null },
      },
      {
        section: "check-in",
        revision: 0,
        value: { date: "2026-12-07", spreadTo: "学部の友達" },
      },
    ])
      expect(FollowThroughUpdateSchema.safeParse(value).success).toBe(true);
  });

  it("版の省略・本人偽装・過長入力・不正な日付・重複した一歩を拒否する", () => {
    for (const value of [
      {},
      { section: "steps", value: [step] },
      { section: "steps", revision: -1, value: [step] },
      { section: "steps", revision: 0, value: [step], roomId: "other" },
      { section: "steps", revision: 0, value: [{ ...step, userId: "x" }] },
      { section: "steps", revision: 0, value: [{ ...step, owner: " " }] },
      { section: "steps", revision: 0, value: [{ ...step, action: "" }] },
      {
        section: "steps",
        revision: 0,
        value: [{ ...step, action: "a".repeat(201) }],
      },
      { section: "steps", revision: 0, value: [{ ...step, due: "12/7" }] },
      { section: "steps", revision: 0, value: [{ ...step, status: "won" }] },
      { section: "steps", revision: 0, value: [step, step] },
      {
        section: "steps",
        revision: 0,
        value: Array.from({ length: FOLLOW_THROUGH_STEPS_MAX + 1 }, () => ({
          ...step,
          id: crypto.randomUUID(),
        })),
      },
      {
        section: "test-card",
        revision: 0,
        value: {
          assumption: "",
          method: "survey",
          measure: "",
          threshold: "",
        },
      },
      {
        section: "learning",
        revision: 0,
        value: { observation: "", insight: "", decision: "pivot" },
      },
      {
        section: "check-in",
        revision: 0,
        value: { date: "2026-13-40", spreadTo: "" },
      },
      { section: "votes", revision: 0, value: [] },
    ])
      expect(FollowThroughUpdateSchema.safeParse(value).success).toBe(false);
  });
});

it("応答は成果の期限・版・下書きの元を持つ", () => {
  expect(
    FollowThroughResponseSchema.safeParse({
      expiresAt: 1,
      revision: 0,
      updatedAt: null,
      plan: EMPTY_FOLLOW_THROUGH_PLAN,
      source: { issue: "課題", question: "問い", idea: "案" },
    }).success,
  ).toBe(true);
});

describe("前提マップ・ミニ実験・プレモーテム・ストーリーボード", () => {
  const assumption = {
    id: "1f2e3d4c-5b6a-4789-8a0b-1c2d3e4f5a6b",
    text: "1 年生は空きコマに一緒に勉強する相手を探している",
    importance: "high",
    evidence: "weak",
    fromPremortem: null,
  };
  const reason = {
    id: "2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d",
    text: "空きコマが同じ人がほとんどいなかった",
  };

  it("4 つの区画を版つきで更新できる", () => {
    for (const value of [
      {
        section: "assumptions",
        revision: 0,
        value: { items: [assumption], firstId: assumption.id },
      },
      {
        section: "assumptions",
        revision: 0,
        value: {
          items: [
            {
              ...assumption,
              importance: null,
              evidence: null,
              fromPremortem: reason.id,
            },
          ],
          firstId: null,
        },
      },
      { section: "premortem", revision: 1, value: [reason] },
      {
        section: "experiment",
        revision: 0,
        value: { method: "interview-five", draft: "最近、空きコマに…" },
      },
      {
        section: "experiment",
        revision: 0,
        value: { method: null, draft: "" },
      },
      {
        section: "storyboard",
        revision: 2,
        value: ["", "", "", "", "", ""],
      },
    ])
      expect(
        FollowThroughUpdateSchema.safeParse(value).success,
        JSON.stringify(value),
      ).toBe(true);
  });

  it("最初に試す印は「重要なのに根拠がない」前提にだけ付け、上限・重複・過長・不明な値を拒否する", () => {
    for (const value of [
      {
        section: "assumptions",
        revision: 0,
        value: {
          items: [{ ...assumption, evidence: "strong" }],
          firstId: assumption.id,
        },
      },
      {
        section: "assumptions",
        revision: 0,
        value: { items: [assumption], firstId: crypto.randomUUID() },
      },
      {
        section: "assumptions",
        revision: 0,
        value: { items: [assumption, assumption], firstId: null },
      },
      {
        section: "assumptions",
        revision: 0,
        value: {
          items: Array.from(
            { length: FOLLOW_THROUGH_ASSUMPTIONS_MAX + 1 },
            () => ({ ...assumption, id: crypto.randomUUID() }),
          ),
          firstId: null,
        },
      },
      {
        section: "assumptions",
        revision: 0,
        value: { items: [{ ...assumption, text: " " }], firstId: null },
      },
      {
        section: "assumptions",
        revision: 0,
        value: { items: [{ ...assumption, importance: "mid" }], firstId: null },
      },
      {
        section: "premortem",
        revision: 0,
        value: [{ ...reason, text: "a".repeat(201) }],
      },
      {
        section: "premortem",
        revision: 0,
        value: Array.from({ length: FOLLOW_THROUGH_PREMORTEM_MAX + 1 }, () => ({
          ...reason,
          id: crypto.randomUUID(),
        })),
      },
      {
        section: "premortem",
        revision: 0,
        value: [{ ...reason, author: "x" }],
      },
      {
        section: "experiment",
        revision: 0,
        value: { method: "survey", draft: "" },
      },
      {
        section: "experiment",
        revision: 0,
        value: {
          method: "interview-five",
          draft: "a".repeat(FOLLOW_THROUGH_DRAFT_MAX + 1),
        },
      },
      {
        section: "storyboard",
        revision: 0,
        value: Array.from({ length: FOLLOW_THROUGH_PANELS_MAX + 1 }, () => ""),
      },
      { section: "storyboard", revision: 0, value: ["", "", ""] },
    ])
      expect(
        FollowThroughUpdateSchema.safeParse(value).success,
        JSON.stringify(value),
      ).toBe(false);
  });

  it("以前の形で保存された計画にも、空の 4 区画を補って読める", () => {
    const { assumptions, premortem, experiment, storyboard, ...before } =
      EMPTY_FOLLOW_THROUGH_PLAN;
    expect(readFollowThroughPlan(before)).toEqual(EMPTY_FOLLOW_THROUGH_PLAN);
    expect(readFollowThroughPlan({ broken: true })).toEqual(
      EMPTY_FOLLOW_THROUGH_PLAN,
    );
  });

  it("1 つの区画だけが今の決まりに合わなくても、ほかの区画は残す", () => {
    const plan = readFollowThroughPlan({
      ...EMPTY_FOLLOW_THROUGH_PLAN,
      steps: [step],
      premortem: [{ id: "not-a-uuid", text: "" }],
    });
    expect(plan.steps).toEqual([step]);
    expect(plan.premortem).toEqual([]);
    // 返した値を書き換えても、共有の空の計画は変わらない。
    plan.steps.push({ ...plan.steps[0] } as (typeof plan.steps)[number]);
    expect(EMPTY_FOLLOW_THROUGH_PLAN.steps).toEqual([]);
  });

  it("各区画を上限いっぱいまで書いても、1 回の更新の本文の上限に収まる", () => {
    // 制御文字は JSON で 6 文字に膨らむ。いちばん長くなる書き方で確かめる。
    const long = "\u0001".repeat(FOLLOW_THROUGH_TEXT_MAX);
    const id = () => crypto.randomUUID();
    const values = [
      {
        section: "assumptions",
        value: {
          items: Array.from({ length: FOLLOW_THROUGH_ASSUMPTIONS_MAX }, () => ({
            id: id(),
            text: long,
            importance: "high",
            evidence: "strong",
            fromPremortem: id(),
          })),
          firstId: null,
        },
      },
      {
        section: "premortem",
        value: Array.from({ length: FOLLOW_THROUGH_PREMORTEM_MAX }, () => ({
          id: id(),
          text: long,
        })),
      },
      {
        section: "experiment",
        value: {
          method: "interview-five",
          draft: "\u0001".repeat(FOLLOW_THROUGH_DRAFT_MAX),
        },
      },
      {
        section: "storyboard",
        value: Array.from({ length: FOLLOW_THROUGH_PANELS_MAX }, () => long),
      },
    ];
    for (const value of values) {
      const body = JSON.stringify({ ...value, revision: 999999 });
      expect(body.length, value.section).toBeLessThanOrEqual(
        FOLLOW_THROUGH_BODY_MAX,
      );
    }
  });
});
