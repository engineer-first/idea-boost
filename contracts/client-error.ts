import { z } from "zod";

// ブラウザで起きた例外の知らせ（POST /api/client-errors）。ログインしていない人の画面からも届く。
// 例外の文には付箋の本文や名前が入りうるので、文は送らず、決めた種類（code）だけを受け取る。
// 利用者・ルームを表す値は持たない。外の人も送れるので、決めた値と形のほかは通さない。

export const CLIENT_ERRORS_PATH = "/api/client-errors";
export const CLIENT_ERROR_MAX_BYTES = 2048;

/** error＝捕まえられなかった例外、rejection＝捕まえられなかった Promise、render＝エラー画面に替わった */
export const CLIENT_ERROR_KINDS = ["error", "rejection", "render"] as const;

export const CLIENT_ERROR_NAMES = [
  "Error",
  "TypeError",
  "ReferenceError",
  "RangeError",
  "SyntaxError",
  "ChunkLoadError",
  "DOMException",
  "other",
] as const;

export const CLIENT_ERROR_CODES = [
  "read-of-nullish",
  "not-a-function",
  "not-defined",
  "stack-overflow",
  "chunk-load",
  "network",
  "dom-operation",
  "storage",
  "react",
  "other",
] as const;

/**
 * 画面の道の先頭（/rooms/<ID> なら rooms）。続きには ID・招待コード・外の人が選んだ文字が入りうるので受け取らない。
 * 画面を足したら、ここにも足す（client-error.spec.ts が app/ と突き合わせる）。
 */
export const CLIENT_ERROR_PAGES = [
  "top",
  "about",
  "account",
  "admin",
  "auth",
  "completed-rooms",
  "demo",
  "en",
  "feedback",
  "guides",
  "home",
  "invite",
  "login",
  "preview",
  "privacy",
  "rooms",
  "security",
  "shared-outcomes",
  "team-device",
  "terms",
  "yt",
  "other",
] as const;

/**
 * ビルドが付ける JS の名前（13 字のハッシュ）と、行:列。
 * 名前を自由にすると、外の人の文を運べてしまう。ビルドの名前の付け方が変わったら直す
 */
export const CLIENT_ERROR_FRAME =
  /^(turbopack-)?[0-9a-z_~-]{13}\.js:\d{1,7}:\d{1,9}$/;

export const ClientErrorReportSchema = z.strictObject({
  kind: z.enum(CLIENT_ERROR_KINDS),
  name: z.enum(CLIENT_ERROR_NAMES),
  code: z.enum(CLIENT_ERROR_CODES),
  page: z.enum(CLIENT_ERROR_PAGES),
  /** 自分たちの JS の中の位置（ファイル名:行:列） */
  frames: z.array(z.string().regex(CLIENT_ERROR_FRAME)).max(3),
});
export type ClientErrorReport = z.input<typeof ClientErrorReportSchema>;
