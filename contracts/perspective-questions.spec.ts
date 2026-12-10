import { describe, expect, it } from "vitest";
import {
  PERSPECTIVE_QUESTION_MAX,
  PerspectiveQuestionsSchema,
} from "./perspective-questions";
import { ServerMessageSchema } from "./room-protocol";

const ready = {
  phase: 1,
  step: 1,
  questions: [
    "使う人は何に困る？",
    "反対する人は何と言う？",
    "ほかの業界ならどうする？",
  ],
};

describe("別の立場からの問いの境界", () => {
  it("問いはちょうど 3 つで、空や長すぎる問いは受けない", () => {
    expect(PerspectiveQuestionsSchema.safeParse(ready).success).toBe(true);
    for (const questions of [
      ready.questions.slice(0, 2),
      [...ready.questions, "4 つ目"],
      ["", ready.questions[1], ready.questions[2]],
      ["あ".repeat(PERSPECTIVE_QUESTION_MAX + 1), "b", "c"],
    ])
      expect(
        PerspectiveQuestionsSchema.safeParse({ ...ready, questions }).success,
      ).toBe(false);
  });

  it("誰の付箋から作ったかや、答え・アイデアの欄は持たない", () => {
    expect(
      PerspectiveQuestionsSchema.safeParse({ ...ready, userId: "someone" })
        .success,
    ).toBe(false);
    expect(
      PerspectiveQuestionsSchema.safeParse({ ...ready, answers: ["a"] })
        .success,
    ).toBe(false);
  });

  it("出たことを知らせるメッセージは問いだけを運ぶ", () => {
    expect(
      ServerMessageSchema.safeParse({
        type: "perspective-questions:ready",
        questions: ready,
      }).success,
    ).toBe(true);
  });
});
