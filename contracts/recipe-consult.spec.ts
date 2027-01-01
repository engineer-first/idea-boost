import { describe, expect, it } from "vitest";
import { ClientMessageSchema } from "./client-messages";
import {
  RECIPE_CONSULT_LIMIT,
  RecipeConsultationSchema,
  RecipeConsultSceneSchema,
} from "./recipe-consult";
import { ServerMessageSchema } from "./server-messages";

const operationId = "11111111-1111-4111-8111-111111111111";
const consultation = {
  scene: "高校の文化祭の出し物を決める",
  cards: [
    {
      recipeId: "quick",
      reason: "1コマで決めきれる",
      axisLabels: { y: "盛り上がり", x: "準備の軽さ" },
    },
    { recipeId: "express", reason: "放課後の15分で", axisLabels: null },
  ],
};

describe("開始待ちで AI に流れを相談する", () => {
  it("1 つの部屋で相談できるのは 2 回まで", () => {
    expect(RECIPE_CONSULT_LIMIT).toBe(2);
  });

  it("場面は前後の空白を除いて 1〜80 文字", () => {
    expect(RecipeConsultSceneSchema.parse("  授業 ")).toBe("授業");
    expect(RecipeConsultSceneSchema.safeParse("   ").success).toBe(false);
    expect(RecipeConsultSceneSchema.safeParse("あ".repeat(81)).success).toBe(
      false,
    );
  });

  it("返事は見本の ID・理由・2軸の名前のカード 1〜3 枚だけを受理する", () => {
    expect(RecipeConsultationSchema.safeParse(consultation).success).toBe(true);
    for (const cards of [
      [],
      [{ recipeId: "free-board", reason: "自由に", axisLabels: null }],
      [{ recipeId: "quick", reason: "", axisLabels: null }],
      [{ recipeId: "quick", reason: "あ".repeat(61), axisLabels: null }],
      Array.from({ length: 4 }, () => consultation.cards[1]),
    ])
      expect(
        RecipeConsultationSchema.safeParse({ ...consultation, cards }).success,
      ).toBe(false);
  });

  it("相談の送信と、全員への結果と、入室時の状態に載る", () => {
    expect(
      ClientMessageSchema.safeParse({
        type: "room:recipe-consult",
        scene: "授業",
        operationId,
      }).success,
    ).toBe(true);
    expect(
      ServerMessageSchema.safeParse({
        type: "room:recipe-consulted",
        recipeConsult: { remaining: 1, consultations: [consultation] },
        operationId,
      }).success,
    ).toBe(true);
    const snapshot = ServerMessageSchema.parse({
      type: "snapshot",
      notes: [],
      members: [],
      phase: { kind: "lobby" },
      decision: null,
      carryovers: [],
      completedVoterIds: [],
      timer: { status: "idle" },
      serverNow: 1_700_000_000_000,
      recipeConsult: { remaining: 2, consultations: [] },
    });
    expect(snapshot).toMatchObject({
      recipeConsult: { remaining: 2, consultations: [] },
    });
  });
});
