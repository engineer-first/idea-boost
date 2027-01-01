import { z } from "zod";
import { AiOutcomeSchema, PrdSourceSchema } from "./outcome-prd";

/**
 * 成果から PRD を組み立てるグラフ。1 枚のカードは「人が書いた指示と、AI の回答」か「人が足した文脈」。
 * カードは親をたどった経路を文脈にし、回答が入ったら指示・回答・親を書き換えない（作り直しは兄弟のカード）。
 * 位置だけは誰でも動かせる。カードは消さず、成果と同じ 180 日で消える。
 */
/** すべてのカードの根。決めた課題・問い・アイデアで、どのカードの経路にも必ず入る。 */
export const GRAPH_ROOT_ID = "outcome";
/** 1 つの成果に置けるカードの数。 */
export const GRAPH_CARDS_MAX = 200;
/** 1 枚のカードが受け取る親（合流）の数。 */
export const GRAPH_PARENTS_MAX = 4;
export const CARD_INSTRUCTION_MAX = 4000;
export const CARD_ANSWER_MAX = 20000;
/** AI に渡す経路の文字数の上限。超えたら古い祖先（選んだカードから遠い方）から外し、外した数を伝える。 */
export const CARD_CONTEXT_MAX = 120000;
/** 1 回の書き込みの本文の上限。指示の上限に JSON の余白を足す。 */
export const GRAPH_BODY_MAX = 16384;
/** カードを置ける範囲。キャンバスの外へ飛ばないようにする。 */
export const GRAPH_POSITION_LIMIT = 100000;
/** 続きのキャンバスで選んで添えられる物の数と、その文の合計の上限。 */
export const GRAPH_CONTEXT_ITEMS_MAX = 24;
export const GRAPH_CONTEXT_TEXT_MAX = 12000;
/** 添える物のある、カードを置く操作の本文の上限（文の改行などのエスケープ分を見込む）。 */
export const GRAPH_CONTEXT_BODY_MAX =
  GRAPH_BODY_MAX + GRAPH_CONTEXT_TEXT_MAX * 2;
/** AI の回答を直す操作の本文の上限（回答の改行などのエスケープ分を見込む）。 */
export const GRAPH_EDIT_BODY_MAX = GRAPH_BODY_MAX + CARD_ANSWER_MAX * 2;
/** モックアップの画面の名前・要約・良かったところの上限。 */
export const GRAPH_MOCKUP_TITLE_MAX = 100;
export const GRAPH_MOCKUP_SUMMARY_MAX = 4000;
export const GRAPH_MOCKUP_LIKED_MAX = 1000;
/** 画面の縮小画像（data URL の文字数）。ブラウザで縮小してから送る。 */
export const GRAPH_MOCKUP_IMAGE_MAX = 400_000;
/** 画面を入れる 1 回の本文の上限。画像に要約と JSON の余白を足す。 */
export const GRAPH_MOCKUP_BODY_MAX = GRAPH_MOCKUP_IMAGE_MAX + 32_768;
/** 縮小画像として受ける形式。HTML などは受けない。 */
export const GRAPH_MOCKUP_IMAGE_PATTERN =
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * prompt は AI に頼む指示、note は人が足す文脈（回答を持たない）。
 * mockup は取り込んだモックアップの 1 画面（文脈。要約と良かったところを持つ）。
 */
export const GraphCardKindSchema = z.enum(["prompt", "note", "mockup"]);
/** 画面から人が書いて置けるカード。モックアップの画面は取り込みで置く。 */
export const GraphPlaceKindSchema = z.enum(["prompt", "note"]);
export const GraphCardIdSchema = z.guid();
export const GraphParentIdSchema = z.union([
  z.literal(GRAPH_ROOT_ID),
  GraphCardIdSchema,
]);
const position = z
  .number()
  .finite()
  .min(-GRAPH_POSITION_LIMIT)
  .max(GRAPH_POSITION_LIMIT);

/**
 * 続きのキャンバスで選んで頼んだ、盤面の物の鍵（features/room/logic/board-ask.ts の BoardPickKey と同じ形）。
 * 付箋 note:<id>、貼った画面 image:<id>、PRD の札 prd、まとめマップ outcome:map、次に試すこと outcome:nextSteps、
 * 決定カード decision:<フェーズ>。頼んだカードへの線をこの物から出す。中身は持たない（中身は context）。
 */
export const GraphAnchorSchema = z
  .string()
  .regex(
    /^(?:(?:note|image):[0-9A-Za-z-]{1,64}|prd|outcome:(?:map|nextSteps)|decision:[123])$/,
  );
export const GraphAnchorsSchema = z
  .array(GraphAnchorSchema)
  .min(1)
  .max(GRAPH_CONTEXT_ITEMS_MAX)
  .refine((keys) => new Set(keys).size === keys.length, {
    message: "同じ物は 1 回だけ選べます。",
  });

export const GraphAnswerSchema = z.object({
  body: z.string().max(CARD_ANSWER_MAX),
  /** AI が名乗ったモデル名。分からなければ null。 */
  model: z.string().max(100).nullable(),
  answeredAt: z.number(),
  /** 自分の AI が答えたか。ほかの人の ID は返さない。 */
  mine: z.boolean(),
  /** 人が直した回答。AI の回答（body）は消さずに残し、画面と AI に渡す経路ではこちらを使う。 */
  edited: z.string().max(CARD_ANSWER_MAX).optional(),
  /** 人が直した時刻。次に直すときに、どの文を見て直したかとして送り返す。 */
  editedAt: z.number().optional(),
});
/** モックアップの画面のカードだけが持つ中身。画像そのものは別の場所で読む（グラフを軽く保つ）。 */
export const GraphMockupSchema = z.object({
  /** 画面の見出し・ボタン・入力欄・文言をブラウザで抜き出した要約。 */
  summary: z.string().max(GRAPH_MOCKUP_SUMMARY_MAX),
  /** 縮小画像があるか。 */
  image: z.boolean(),
  /** 「どこが良かったか」。閲覧者の誰でも書き換えられ、書いた人は残さない。 */
  liked: z.string().max(GRAPH_MOCKUP_LIKED_MAX),
});
export const GraphCardSchema = z.object({
  id: GraphCardIdSchema,
  kind: GraphCardKindSchema,
  parents: z.array(GraphParentIdSchema).min(1).max(GRAPH_PARENTS_MAX),
  /** prompt では指示、note では本文、mockup では画面の名前。 */
  instruction: z.string().max(CARD_INSTRUCTION_MAX),
  /** prompt で回答が入るまでは null（実行待ち）。note は常に null。 */
  answer: GraphAnswerSchema.nullable(),
  x: position,
  y: position,
  createdAt: z.number(),
  /** 自分が置いたカードか。 */
  mine: z.boolean(),
  /** mockup のカードだけが持つ。 */
  mockup: GraphMockupSchema.optional(),
  /** 盤面の物を選んで頼んだカードだけが持つ。線をこの物から出す。 */
  anchors: z.array(GraphAnchorSchema).optional(),
});
export const GraphResponseSchema = z.object({
  expiresAt: z.number(),
  source: PrdSourceSchema,
  /** 置いた順（親は必ず子より前）。 */
  cards: z.array(GraphCardSchema),
});
/** 直し始めた後にほかの人が直していたときの断り。今の文を返す。 */
export const GraphEditConflictSchema = z.object({
  latest: GraphResponseSchema,
});

/**
 * 続きのキャンバスで選び、頼むカードに添える物（付箋・貼った画面・PRD・まとめマップ・次に試すこと・
 * 親に入りきらなかったカード）。文はそのとき見えていた中身で、PRD はサーバーが今の下書きを入れる。
 * 書いた人の名前は入れない。
 */
export const GraphContextItemKindSchema = z.enum([
  "note",
  "image",
  "prd",
  "outcomeMap",
  "nextSteps",
  "card",
]);
export const GraphContextItemSchema = z.strictObject({
  kind: GraphContextItemKindSchema,
  text: z.string().max(GRAPH_CONTEXT_TEXT_MAX),
});
export const GraphContextSchema = z
  .array(GraphContextItemSchema)
  .max(GRAPH_CONTEXT_ITEMS_MAX)
  .refine(
    (items) =>
      items.reduce((sum, item) => sum + item.text.length, 0) <=
      GRAPH_CONTEXT_TEXT_MAX,
    { message: "添える物の文が長すぎます。" },
  )
  // PRD は読むときに今の全文へ差し替えるので、1 枚のカードに 1 つまで。
  .refine((items) => items.filter((item) => item.kind === "prd").length <= 1, {
    message: "企画書は 1 つまで添えられます。",
  });

/** 画面から人が書く操作。回答は各自の AI（MCP）だけが書く。 */
export const GraphCreateCardSchema = z.strictObject({
  action: z.literal("create"),
  kind: GraphPlaceKindSchema,
  parents: z.array(GraphParentIdSchema).min(1).max(GRAPH_PARENTS_MAX),
  instruction: z.string().trim().min(1).max(CARD_INSTRUCTION_MAX),
  x: position,
  y: position,
  /** 続きのキャンバスで選んで添えた物。置いた人の AI にだけ渡す。 */
  context: GraphContextSchema.optional(),
  /** 選んだ盤面の物の鍵。線をこの物から出す。全員に返す。 */
  anchors: GraphAnchorsSchema.optional(),
});
export const GraphMoveCardSchema = z.strictObject({
  action: z.literal("move"),
  cardId: GraphCardIdSchema,
  x: position,
  y: position,
});
/** 取り込んだモックアップの 1 画面を、根につながる文脈のカードとして置く。 */
export const GraphCreateMockupSchema = z.strictObject({
  action: z.literal("mockup"),
  title: z.string().trim().min(1).max(GRAPH_MOCKUP_TITLE_MAX),
  summary: z.string().trim().max(GRAPH_MOCKUP_SUMMARY_MAX),
  image: z
    .string()
    .max(GRAPH_MOCKUP_IMAGE_MAX)
    .regex(GRAPH_MOCKUP_IMAGE_PATTERN)
    .nullable(),
  x: position,
  y: position,
});
/** モックアップの画面の「どこが良かったか」を書き換える。 */
export const GraphLikedSchema = z.strictObject({
  action: z.literal("liked"),
  cardId: GraphCardIdSchema,
  liked: z.string().trim().max(GRAPH_MOCKUP_LIKED_MAX),
});
/** AI の回答を人が直す。閲覧者の誰でも直せ、AI の回答は消さない。 */
export const GraphEditSchema = z.strictObject({
  action: z.literal("edit"),
  cardId: GraphCardIdSchema,
  body: z.string().trim().min(1).max(CARD_ANSWER_MAX),
  /**
   * 直し始めたときに見ていた文の editedAt（まだだれも直していなければ null）。
   * 違えば、その間にほかの人が直しているので断る。公開の前から開いている画面は送らない。
   */
  seenEditedAt: z.number().nullable().optional(),
});
export const GraphActionSchema = z.discriminatedUnion("action", [
  GraphCreateCardSchema,
  GraphMoveCardSchema,
  GraphCreateMockupSchema,
  GraphLikedSchema,
  GraphEditSchema,
]);

/** AI に渡す経路の 1 歩。根から選んだカードの手前まで、共有の祖先は 1 回だけ並ぶ。 */
export const GraphPathStepSchema = z.object({
  id: GraphCardIdSchema,
  kind: GraphCardKindSchema,
  instruction: z.string(),
  answer: z.string().nullable(),
});
export const GraphCardContextSchema = z.object({
  outcome: AiOutcomeSchema,
  path: z.array(GraphPathStepSchema),
  /** 上限を超えて外した祖先の数。 */
  omitted: z.int().nonnegative(),
  card: z.object({
    id: GraphCardIdSchema,
    instruction: z.string(),
    answer: z.string().nullable(),
    /** 親が 2 つ以上（合流）か。 */
    merged: z.boolean(),
    /** 選んで添えた物。置いた本人の AI にだけ返す。 */
    context: z.array(GraphContextItemSchema).optional(),
  }),
});

export type GraphPlaceKind = z.infer<typeof GraphPlaceKindSchema>;
export type GraphCreateMockup = z.infer<typeof GraphCreateMockupSchema>;
export type GraphCard = z.infer<typeof GraphCardSchema>;
export type GraphResponse = z.infer<typeof GraphResponseSchema>;
export type GraphCreateCard = z.infer<typeof GraphCreateCardSchema>;
export type GraphAction = z.infer<typeof GraphActionSchema>;
/** 操作ごとの本文の上限。画面の中継（Route Handler）と api-worker で同じものを使う。 */
export function graphActionBodyMax(action: GraphAction): number {
  if (action.action === "mockup") return GRAPH_MOCKUP_BODY_MAX;
  if (action.action === "edit") return GRAPH_EDIT_BODY_MAX;
  // 選んだ物を添えてカードを置くときは、添えた文の分まで受ける。
  return action.action === "create" && (action.context?.length ?? 0) > 0
    ? GRAPH_CONTEXT_BODY_MAX
    : GRAPH_BODY_MAX;
}
export type GraphPathStep = z.infer<typeof GraphPathStepSchema>;
export type GraphCardContext = z.infer<typeof GraphCardContextSchema>;
export type GraphContextItem = z.infer<typeof GraphContextItemSchema>;
export type GraphAnchor = z.infer<typeof GraphAnchorSchema>;
