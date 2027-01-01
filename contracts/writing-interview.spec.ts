import { describe, expect, it } from "vitest";
import { ServerMessageSchema } from "./server-messages";
import {
  WRITING_INTERVIEW_PROMPT_MAX,
  WritingInterviewSchema,
} from "./writing-interview";

const ready = {
  phase: 1,
  step: 1,
  prompts: [
    "使う人は何に困る？",
    "反対する人は何と言う？",
    "ほかの業界ならどうする？",
  ],
};

describe("インタビューの境界", () => {
  it("聞くことはちょうど 3 つで、空や長すぎるものは受けない", () => {
    expect(WritingInterviewSchema.safeParse(ready).success).toBe(true);
    for (const prompts of [
      ready.prompts.slice(0, 2),
      [...ready.prompts, "4 つ目"],
      ["", ready.prompts[1], ready.prompts[2]],
      ["あ".repeat(WRITING_INTERVIEW_PROMPT_MAX + 1), "b", "c"],
    ])
      expect(
        WritingInterviewSchema.safeParse({ ...ready, prompts }).success,
      ).toBe(false);
  });

  it("誰の付箋から作ったかや、答え・アイデアの欄は持たない", () => {
    expect(
      WritingInterviewSchema.safeParse({ ...ready, userId: "someone" }).success,
    ).toBe(false);
    expect(
      WritingInterviewSchema.safeParse({ ...ready, answers: ["a"] }).success,
    ).toBe(false);
  });

  it("出たことを知らせるメッセージは聞くことだけを運ぶ", () => {
    expect(
      ServerMessageSchema.safeParse({
        type: "writing-interview:ready",
        interview: ready,
      }).success,
    ).toBe(true);
  });
});
