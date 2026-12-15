import type { NoteComment } from "@/contracts/note-comment";

// 付箋のコメントの見本（ADR 0068）。書き手は届かないので、本人の分にだけ mine が付く。
/** ほかの人が書いたコメント。 */
export const NOTE_COMMENT_OTHERS_FIXTURE: NoteComment = {
  id: "c0000000-0000-4000-8000-000000000001",
  body: "通学中の話です",
  createdAt: "2026-12-15T03:00:00.000Z",
};
/** 自分が書いたコメント（消すボタンが付く）。 */
export const NOTE_COMMENT_MINE_FIXTURE: NoteComment = {
  id: "c0000000-0000-4000-8000-000000000002",
  body: "週 3 回くらい",
  createdAt: "2026-12-15T03:01:00.000Z",
  mine: true,
};
export const NOTE_COMMENTS_FIXTURE: NoteComment[] = [
  NOTE_COMMENT_OTHERS_FIXTURE,
  NOTE_COMMENT_MINE_FIXTURE,
  {
    id: "c0000000-0000-4000-8000-000000000003",
    body: "雨の日は特に多いです。\n似た付箋とまとめてもよさそう",
    createdAt: "2026-12-15T03:02:00.000Z",
  },
];

/** 欄の中でスクロールする長さの見本。 */
export const LONG_NOTE_COMMENTS_FIXTURE: NoteComment[] = Array.from(
  { length: 12 },
  (_, index) => ({
    id: `c0000000-0000-4000-8000-${String(100 + index).padStart(12, "0")}`,
    body: `補足 ${index + 1}：区切りの無い長い文でも欄からはみ出さずに折り返して読めることを確かめるための見本です`,
    createdAt: "2026-12-15T03:00:00.000Z",
    ...(index % 4 === 1 ? { mine: true as const } : {}),
  }),
);
