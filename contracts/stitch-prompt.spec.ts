import { describe, expect, it } from "vitest";
import { ClientMessageSchema } from "./client-messages";
import { ServerMessageSchema } from "./server-messages";
import {
  STITCH_PROMPT_DRAFT_MAX,
  STITCH_PROMPT_EXAMPLE_MAX,
  StitchPromptStateSchema,
} from "./stitch-prompt";

describe("Stitch への依頼文の雛形の境界", () => {
  it("下書きは上限の長さまで。空は雛形に戻す合図として受ける", () => {
    expect(
      ClientMessageSchema.safeParse({ type: "stitch-prompt:draft", body: "" })
        .success,
    ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        type: "stitch-prompt:draft",
        body: "あ".repeat(STITCH_PROMPT_DRAFT_MAX + 1),
      }).success,
    ).toBe(false);
    expect(
      ClientMessageSchema.safeParse({
        type: "stitch-prompt:draft",
        body: "依頼文",
        userId: "someone-else",
      }).success,
    ).toBe(false);
  });

  it("例を頼むのは操作 ID だけ。決めた内容はクライアントから渡さない", () => {
    expect(
      ClientMessageSchema.safeParse({
        type: "stitch-prompt:examples",
        operationId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(true);
    expect(
      ClientMessageSchema.safeParse({
        type: "stitch-prompt:examples",
        operationId: "11111111-1111-4111-8111-111111111111",
        idea: "ほかの案",
      }).success,
    ).toBe(false);
  });

  it("例は 3 つの欄だけで、それぞれ短い。作っている途中・作れなかったときは例を持たない", () => {
    const ready = {
      draft: null,
      examples: {
        status: "ready",
        users: "サークルの部員",
        scene: "練習前に三脚を探すとき",
        look: "明るく、片手で押せる",
      },
    };
    expect(StitchPromptStateSchema.safeParse(ready).success).toBe(true);
    expect(
      StitchPromptStateSchema.safeParse({
        ...ready,
        examples: {
          ...ready.examples,
          look: "あ".repeat(STITCH_PROMPT_EXAMPLE_MAX + 1),
        },
      }).success,
    ).toBe(false);
    expect(
      StitchPromptStateSchema.safeParse({
        draft: null,
        examples: { status: "pending", users: "x" },
      }).success,
    ).toBe(false);
    // AI を使えない環境では例の欄を出さない（null）。
    expect(
      StitchPromptStateSchema.safeParse({ draft: "下書き", examples: null })
        .success,
    ).toBe(true);
  });

  it("例の状態は全員へ送る。下書きは送らない", () => {
    expect(
      ServerMessageSchema.safeParse({
        type: "stitch-prompt:examples-updated",
        examples: { status: "failed" },
        operationId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(true);
    expect(
      ServerMessageSchema.safeParse({
        type: "stitch-prompt:examples-updated",
        examples: { status: "failed" },
        draft: "ほかの人の下書き",
        operationId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(false);
  });
});
