import type { AiRequest } from "./ai-requests";

type StitchAiRequest = Extract<AiRequest, { kind: "stitch-prompt" }>;
type PrdAiRequest = Extract<AiRequest, { kind: "prd-section" }>;

/** 依頼文の雛形の壁打ちの依頼（spec と stories で共有する）。 */
export function stitchAiRequestFixture(
  overrides: Partial<StitchAiRequest> = {},
): StitchAiRequest {
  return {
    kind: "stitch-prompt",
    id: "11111111-1111-4111-8111-111111111111",
    status: "waiting",
    message: "使う人を写真部の 1 年生にして、画面は 3 つに絞って",
    before: "部室の備品の持ち出しを記録するアプリの画面を作ってください。",
    after: null,
    reply: null,
    createdAt: 1,
    ...overrides,
  };
}

/** 答えが届いた、雛形の壁打ちの依頼。 */
export function answeredStitchAiRequestFixture(
  overrides: Partial<StitchAiRequest> = {},
): StitchAiRequest {
  return stitchAiRequestFixture({
    status: "answered",
    after:
      "写真部の 1 年生が、撮影会の前日にレンズを借りる画面を 3 つ作ってください。",
    reply:
      "使う人を写真部の 1 年生に書き換え、画面を「一覧」「借りる」「返す」の 3 つに絞りました。",
    ...overrides,
  });
}

/** PRD の節の続きの依頼。 */
export function prdAiRequestFixture(
  overrides: Partial<PrdAiRequest> = {},
): PrdAiRequest {
  return {
    kind: "prd-section",
    id: "77777777-7777-4777-8777-777777777777",
    status: "waiting",
    message: "この節の続きを書いてください。",
    section: "problem",
    reply: null,
    createdAt: 1,
    ...overrides,
  };
}
