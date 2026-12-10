// インタビュー（ADR 0056）。1 人のルームの個人で書くステップで、人が 3 枚書いたら、
// Workers AI がインタビューのように「今そのステップで書く物」を引き出す聞き方を 3 つ作り、
// マイ付箋の書く欄にカードで出す。聞くだけで、答え・案・問い（How Might We）は書かない。
// フェーズ 2 の「問い」とは別の物なので、この機能を「問い」と呼ばない（用語集）。
// 1 ステップ 1 回。一度出たら消さず、作り直さない。作れなかったら何も出さない。
import { z } from "zod";

export const WRITING_INTERVIEW_PROMPT_MAX = 60;
export const WRITING_INTERVIEW_PROMPT_COUNT = 3;
// 人がこの枚数を書いたら作る。考えるのは人が先。
export const WRITING_INTERVIEW_AFTER_NOTES = 3;
// ルームで AI を呼ぶ回数の上限。失敗も 1 回に数える。
export const WRITING_INTERVIEW_ROOM_LIMIT = 6;

export const WritingInterviewSchema = z.strictObject({
  phase: z.int().min(1).max(3),
  step: z.int().min(1).max(20),
  // インタビューで聞くこと。1 つが 1 枚のカード。
  prompts: z
    .array(z.string().trim().min(1).max(WRITING_INTERVIEW_PROMPT_MAX))
    .length(WRITING_INTERVIEW_PROMPT_COUNT),
});
export type WritingInterview = z.infer<typeof WritingInterviewSchema>;
