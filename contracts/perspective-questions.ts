// 別の立場からの問い（ADR 0056）。1 人のルームの個人で書くステップで、人が 3 枚書いたら
// Workers AI が別の立場からの問いを 3 つ作り、盤面の横にカードで出す。問いだけで、答えや案は出さない。
// 1 ステップ 1 回。一度出た問いは消さず、作り直さない。作れなかったら何も出さない。
import { z } from "zod";

export const PERSPECTIVE_QUESTION_MAX = 60;
export const PERSPECTIVE_QUESTION_COUNT = 3;
// 人がこの枚数を書いたら作る。考えるのは人が先。
export const PERSPECTIVE_QUESTIONS_AFTER_NOTES = 3;
// ルームで AI を呼ぶ回数の上限。失敗も 1 回に数える。
export const PERSPECTIVE_QUESTIONS_ROOM_LIMIT = 6;

export const PerspectiveQuestionsSchema = z.strictObject({
  phase: z.int().min(1).max(3),
  step: z.int().min(1).max(20),
  questions: z
    .array(z.string().trim().min(1).max(PERSPECTIVE_QUESTION_MAX))
    .length(PERSPECTIVE_QUESTION_COUNT),
});
export type PerspectiveQuestions = z.infer<typeof PerspectiveQuestionsSchema>;
