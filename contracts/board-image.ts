// フリーボードに置く画面のカード（画像・コードの画面）。中身（画像・要約）は RoomDO に BLOB で持ち、
// WS では id・番号・位置・大きさだけを送る。中身は在籍者だけが HTTP で読む（ADR 0046）。
import { z } from "zod";
import { CANVAS_COORDINATE_LIMIT } from "./board";

/** 1 つのルームに置ける画面の数（消したものは数えない）。 */
export const BOARD_IMAGE_LIMIT = 40;
/** ブラウザで縮小した後の長い辺と、1 枚の大きさの上限。 */
export const BOARD_IMAGE_MAX_SIDE = 1600;
export const BOARD_IMAGE_MAX_BYTES = 1_500_000;
/** コードの画面の要約（見出し・ボタン・文言）と、デザインの Markdown の上限。 */
export const BOARD_CODE_SUMMARY_MAX = 16000;
/** 画面の HTML（Stitch の書き出し）1 枚の大きさの上限。 */
export const BOARD_HTML_MAX_BYTES = 500_000;
/** 画面の HTML の形式。返すときは BOARD_HTML_CSP を付ける。 */
export const BOARD_HTML_CONTENT_TYPE = "text/html; charset=utf-8";
/** 1 回の貼り付け・zip で置ける画面の数の上限。 */
export const BOARD_HTML_SCREENS_MAX = 12;

// 画面の HTML が読みに行ってよい先（Stitch の書き出しが使う物だけ）。
const BOARD_HTML_SOURCES = [
  "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src data: blob: https://lh3.googleusercontent.com",
  "connect-src 'none'",
  "form-action 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
];

/**
 * 板の画面の HTML を返すときの CSP（ADR 0066）。sandbox に allow-scripts も allow-same-origin も付けず、
 * 中身はアプリと別の origin で、スクリプトを一切動かさずに描く。見た目は貼った人のタブで焼き固めてある。
 */
export const BOARD_HTML_CSP = [
  "sandbox",
  "default-src 'none'",
  "script-src 'none'",
  ...BOARD_HTML_SOURCES,
  "frame-ancestors 'self'",
].join("; ");

/**
 * 貼った人のタブで、画面の HTML を 1 度だけ動かして焼き固めるときの CSP（meta で入れる）。
 * Tailwind の CDN と中に書いたスクリプトだけを動かし、外へ送る通信は止める。
 */
export const BOARD_HTML_BAKE_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline' https://cdn.tailwindcss.com",
  ...BOARD_HTML_SOURCES,
].join("; ");
/** 板の上での大きさの範囲（盤面の座標）。 */
export const BOARD_IMAGE_MIN_SIZE = 40;
export const BOARD_IMAGE_MAX_SIZE = 2000;

export const BOARD_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;
export const BoardImageContentTypeSchema = z.enum(BOARD_IMAGE_TYPES);
export type BoardImageContentType = z.infer<typeof BoardImageContentTypeSchema>;

/** image は画像、code は貼った画面の HTML（前の版は要約の文字）とデザインの Markdown（画像を持たない）。 */
export const BoardImageKindSchema = z.enum(["image", "code"]);
export type BoardImageKind = z.infer<typeof BoardImageKindSchema>;

const coordinate = z
  .number()
  .finite()
  .min(-CANVAS_COORDINATE_LIMIT)
  .max(CANVAS_COORDINATE_LIMIT);
const size = z
  .number()
  .finite()
  .min(BOARD_IMAGE_MIN_SIZE)
  .max(BOARD_IMAGE_MAX_SIZE);

export const BoardImagePlacementSchema = z.strictObject({
  imageId: z.guid(),
  x: coordinate,
  y: coordinate,
  width: size,
  height: size,
});
export type BoardImagePlacement = z.infer<typeof BoardImagePlacementSchema>;

/** 板に置いた画面。番号は置いた順（「画面 1」…）で、消しても詰めない。名前は持たない。 */
export const BoardImageSchema = z.object({
  id: z.guid(),
  seq: z.number().int().min(1),
  kind: BoardImageKindSchema,
  x: coordinate,
  y: coordinate,
  width: size,
  height: size,
});
export type BoardImage = z.infer<typeof BoardImageSchema>;

/** 置く人が送る形（HTTP の検索文字列）。id は置く人の画面で作り、送り直しても 1 枚にする。 */
export const BoardImageDraftSchema = z.strictObject({
  id: z.guid(),
  kind: BoardImageKindSchema,
  x: z.coerce.number().pipe(coordinate),
  y: z.coerce.number().pipe(coordinate),
  width: z.coerce.number().pipe(size),
  height: z.coerce.number().pipe(size),
});
export type BoardImageDraft = z.infer<typeof BoardImageDraftSchema>;

/** 置けなかった理由。画面の文言は呼ぶ側で訳す。 */
export const BoardImageRejectionSchema = z.enum([
  "limit",
  "format",
  "too-large",
  "unavailable",
]);
export type BoardImageRejection = z.infer<typeof BoardImageRejectionSchema>;
export const BoardImageUploadResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), image: BoardImageSchema }),
  z.object({ ok: z.literal(false), reason: BoardImageRejectionSchema }),
]);
export type BoardImageUploadResponse = z.infer<
  typeof BoardImageUploadResponseSchema
>;
