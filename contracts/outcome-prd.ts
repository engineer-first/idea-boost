import { z } from "zod";

/**
 * 成果から書き起こす PRD の下書き。完了ルームの閲覧者が節ごとに書き、各自の AI（MCP）も同じ節へ書く。
 * 節ごとに版を持ち、別の節を同時に書いても重ならない。書いた版は消さず、成果と同じ 180 日で消える。
 * 節を増やすときは PRD_SECTION_KEYS に足すだけで、保存の形は変わらない。
 */
export const PRD_SECTION_KEYS = [
  "problem",
  "users",
  "solution",
  // 続きのキャンバスで貼った画面と、使う人が進む順番（ADR 0052）。
  "screens",
  "features",
  "metrics",
  "outOfScope",
  "openQuestions",
] as const;
/** 1 つの節の本文の上限。 */
export const PRD_SECTION_BODY_MAX = 4000;
/** 1 回の更新の本文の上限。節の上限に JSON の余白を足す。 */
export const PRD_BODY_MAX = 16384;
/** 1 つの節に残す版の数。達したら、それより前の版は残したまま最新の版を書き換える。 */
export const PRD_SECTION_VERSIONS_MAX = 500;

export const PrdSectionKeySchema = z.enum(PRD_SECTION_KEYS);
/** その版を書いたのが人か、各自の AI か。 */
export const PrdAuthorSchema = z.enum(["person", "ai"]);
const revision = z.int().nonnegative();

export const PrdSectionSchema = z.strictObject({
  key: PrdSectionKeySchema,
  body: z.string().max(PRD_SECTION_BODY_MAX),
  /** 0 はまだ一度も書いていない。 */
  revision,
  updatedAt: z.number().nullable(),
  author: PrdAuthorSchema.nullable(),
});
export const PrdSourceSchema = z.object({
  issue: z.string(),
  question: z.string(),
  idea: z.string(),
});
/**
 * 本人がつないだ AI に渡す、決めた内容。決めていない課題・問い（フリーボードから決めた部屋）は
 * 項目ごと入れない。フリーボードから決めた部屋は、決めたときの板の付箋（外したものと決めた案を除く）を添える。
 */
export const AiOutcomeSchema = z.object({
  issue: z.string().min(1).optional(),
  question: z.string().min(1).optional(),
  idea: z.string(),
  boardNotes: z.array(z.string().min(1)).optional(),
});
export const PrdResponseSchema = z.object({
  expiresAt: z.number(),
  source: PrdSourceSchema,
  /** PRD_SECTION_KEYS の順に、すべての節を返す。 */
  sections: z.array(PrdSectionSchema),
  /**
   * 自分の AI からつなぐ先。つなげる環境でだけ返す。
   * signInRequired はゲストで、Google でログインするとつなげることを示す。
   */
  connector: z
    .object({ url: z.url(), signInRequired: z.boolean().optional() })
    .nullable()
    .optional(),
});
/** 1 つの節を差し替える。revision はその節の版で、違えば 409 で最新を返す。書き手は境界の内側で決める。 */
export const PrdUpdateSchema = z.strictObject({
  section: PrdSectionKeySchema,
  revision,
  body: z.string().max(PRD_SECTION_BODY_MAX),
});
export const PrdConflictSchema = z.object({
  error: z.string(),
  latest: PrdResponseSchema,
});

export type PrdSectionKey = z.infer<typeof PrdSectionKeySchema>;
export type PrdAuthor = z.infer<typeof PrdAuthorSchema>;
export type PrdSection = z.infer<typeof PrdSectionSchema>;
export type PrdSource = z.infer<typeof PrdSourceSchema>;
export type PrdResponse = z.infer<typeof PrdResponseSchema>;
export type PrdUpdate = z.infer<typeof PrdUpdateSchema>;
export type AiOutcome = z.infer<typeof AiOutcomeSchema>;
