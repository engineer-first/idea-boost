// 「言葉をつまむ」。2-1（問いを書く個人のステップ）で、決めた課題の文の「いつ・だれ・何」の言葉を
// 押すと別の言葉に入れ替わり、問いの角度が変わる。入れ替える言葉だけを Workers AI が出し、問いは人が書く。
import { z } from "zod";

export const WORD_SWAP_KINDS = ["when", "who", "what"] as const;
/** 1 つの言葉につき、入れ替える言葉の数（元の言葉は含まない）。AI の答えに使えない物があれば減る。 */
export const WORD_SWAPS_PER_WORD = 3;
export const WORD_SWAPS_MIN = 2;
export const WORD_SWAP_MAX_LENGTH = 30;

const WordSchema = z.string().trim().min(1).max(WORD_SWAP_MAX_LENGTH);

// 課題の文を前から順に分けた物。words の先頭は元の言葉なので、つなげると元の文に戻る。
export const WordSwapPartSchema = z.union([
  z.strictObject({ text: z.string().min(1) }),
  z.strictObject({
    kind: z.enum(WORD_SWAP_KINDS),
    words: z
      .array(WordSchema)
      .min(WORD_SWAPS_MIN + 1)
      .max(WORD_SWAPS_PER_WORD + 1),
  }),
]);
export type WordSwapPart = z.infer<typeof WordSwapPartSchema>;

export const WordSwapPartsSchema = z
  .array(WordSwapPartSchema)
  // 言葉は 3 つまでなので、間の文を入れても 7 つを超えない。
  .max(WORD_SWAP_KINDS.length * 2 + 1)
  .refine((parts) => parts.some((part) => "words" in part));
