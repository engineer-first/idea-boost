import { describe, expect, it } from "vitest";
import {
  EMPTY_FOLLOW_THROUGH_PLAN,
  FOLLOW_THROUGH_STEPS_MAX,
  FollowThroughResponseSchema,
  FollowThroughUpdateSchema,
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
