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

/** ID・招待コードを落とした画面の道（lib/analytics の置き換えと同じ記号） */
const SAFE_SEGMENT = /^(:id|:code|[a-z][a-z-]{0,39})$/;

export const ClientErrorReportSchema = z.strictObject({
  kind: z.enum(CLIENT_ERROR_KINDS),
  name: z.enum(CLIENT_ERROR_NAMES),
  code: z.enum(CLIENT_ERROR_CODES),
  page: z
    .string()
    .max(200)
    .refine((v) => v.startsWith("/"))
    // 画面の側の置き換えが漏れても、ID らしい区切りはここで落とす
    .transform((v) =>
      v
        .split("/")
        .map((part) => (part === "" || SAFE_SEGMENT.test(part) ? part : ":id"))
        .join("/"),
    ),
  /** 自分たちの JS の中の位置（ファイル名:行:列） */
  frames: z
    .array(z.string().regex(/^[\w.~-]{1,80}\.js:\d{1,7}:\d{1,9}$/))
    .max(3),
});
export type ClientErrorReport = z.input<typeof ClientErrorReportSchema>;
