// 続きのキャンバスの「依頼文の雛形」（Stitch で画面を作るための依頼文）。
// 雛形の本体は決めた課題・問い・アイデアから AI なしで組み立て、画面で各自が書き換える。
// 書き換えた文は 1 人 1 つの「自分だけの下書き」として RoomDO に残し、本人にだけ返す。
// Workers AI は埋める所（使う人・いちばん大事な場面・見た目）の例を、押したときに部屋で 1 回だけ作る。
import { z } from "zod";

export const STITCH_PROMPT_DRAFT_MAX = 4000;
export const STITCH_PROMPT_EXAMPLE_MAX = 60;

export const StitchPromptDraftSchema = z.string().max(STITCH_PROMPT_DRAFT_MAX);

const ExampleText = z.string().trim().min(1).max(STITCH_PROMPT_EXAMPLE_MAX);

// 埋める所の例の状態。idle はまだ頼まれていない。作れなかったときも作り直さない。
export const StitchPromptExamplesSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("idle") }),
  z.strictObject({ status: z.literal("pending") }),
  z.strictObject({ status: z.literal("failed") }),
  z.strictObject({
    status: z.literal("ready"),
    users: ExampleText,
    scene: ExampleText,
    look: ExampleText,
  }),
]);
export type StitchPromptExamples = z.infer<typeof StitchPromptExamplesSchema>;

// 続きのルームのフリーボードで、本人の snapshot にだけ付く。
// draft は本人の下書き（無ければ null で、画面は雛形を出す）。examples は AI を使えない環境では null。
export const StitchPromptStateSchema = z.strictObject({
  draft: StitchPromptDraftSchema.nullable(),
  examples: StitchPromptExamplesSchema.nullable(),
});
export type StitchPromptState = z.infer<typeof StitchPromptStateSchema>;
