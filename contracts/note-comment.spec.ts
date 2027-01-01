import { describe, expect, it } from "vitest";
import { parseClientMessage } from "./client-messages";
import {
  canCommentAt,
  NOTE_COMMENT_MAX_LENGTH,
  NoteCommentSchema,
} from "./note-comment";
import type { RoomPhase } from "./phase";
import { parseServerMessage } from "./server-messages";

// 届いた文字列を読む境界の関数に、JSON にして渡す。
const parseClient = (message: unknown) =>
  parseClientMessage(JSON.stringify(message));
const parseServer = (message: unknown) =>
  parseServerMessage(JSON.stringify(message));

const NOTE_ID = "a0000000-0000-4000-8000-000000000001";
const COMMENT_ID = "c0000000-0000-4000-8000-000000000001";

describe("付箋のコメントを書ける所", () => {
  it.each<[string, RoomPhase, boolean]>([
    ["開始待ち", { kind: "lobby" }, false],
    ["書く（1-1）", { kind: "step", phase: 1, step: 1 }, false],
    ["共有（1-2）", { kind: "step", phase: 1, step: 2 }, false],
    ["整理（1-3）", { kind: "step", phase: 1, step: 3 }, true],
    ["投票（1-4）", { kind: "step", phase: 1, step: 4 }, true],
    ["決定（1-5）", { kind: "step", phase: 1, step: 5 }, true],
    ["問いの投票（2-3）", { kind: "step", phase: 2, step: 3 }, true],
    ["アイデアの共有（3-2）", { kind: "step", phase: 3, step: 2 }, false],
    ["2軸（3-3）", { kind: "step", phase: 3, step: 3 }, true],
    ["フリーボード", { kind: "free" }, true],
    [
      "並べ替えて 2 番目に置いた整理",
      { kind: "step", phase: 2, step: 2, stepKind: "group" },
      true,
    ],
    [
      "並べ替えて 3 番目に置いた共有",
      { kind: "step", phase: 1, step: 3, stepKind: "share" },
      false,
    ],
  ])("%s は %s", (_name, phase, expected) => {
    expect(canCommentAt(phase)).toBe(expected);
  });
});

describe("付箋のコメントの形", () => {
  it("書き手の ID を持つコメントは受け取らない", () => {
    const comment = {
      id: COMMENT_ID,
      body: "ゼミの外の人とも、という意味",
      createdAt: "2026-12-15T00:00:00.000Z",
    };
    expect(NoteCommentSchema.safeParse(comment).success).toBe(true);
    expect(
      NoteCommentSchema.safeParse({ ...comment, authorId: NOTE_ID }).success,
    ).toBe(false);
  });

  it("書くメッセージは前後の空白を落とし、空と上限を超える本文を拒む", () => {
    const base = {
      type: "note:comment:add",
      noteId: NOTE_ID,
      commentId: COMMENT_ID,
    };
    expect(parseClient({ ...base, body: "  補足です \n" })).toEqual({
      ...base,
      body: "補足です",
    });
    expect(parseClient({ ...base, body: " \n " })).toBeNull();
    expect(
      parseClient({
        ...base,
        body: "あ".repeat(NOTE_COMMENT_MAX_LENGTH + 1),
      }),
    ).toBeNull();
    expect(
      parseClient({
        ...base,
        body: "あ".repeat(NOTE_COMMENT_MAX_LENGTH),
      }),
    ).not.toBeNull();
  });

  it("書くメッセージに書き手の ID を足すと拒む", () => {
    expect(
      parseClient({
        type: "note:comment:add",
        noteId: NOTE_ID,
        commentId: COMMENT_ID,
        body: "補足です",
        authorId: NOTE_ID,
      }),
    ).toBeNull();
  });

  it("コメントの無い付箋（comments を省いた付箋）も今までどおり受け取る", () => {
    const note = {
      id: NOTE_ID,
      authorId: NOTE_ID,
      content: "付箋",
      contentRevision: 0,
      visibility: "shared",
      color: "yellow",
      x: 0,
      y: 0,
      stackOrder: 0,
      createdAt: "now",
      updatedAt: "now",
      dotVotes: {
        subjective: { votedByMe: false, ownCount: 0 },
        objective: { votedByMe: false, ownCount: 0 },
      },
    };
    const parsed = parseServer({ type: "note:updated", note });
    expect(parsed?.type === "note:updated" && parsed.note.comments).toBe(
      undefined,
    );
    const withComment = parseServer({
      type: "note:updated",
      note: {
        ...note,
        comments: [
          { id: COMMENT_ID, body: "補足です", createdAt: "now", mine: true },
        ],
      },
    });
    expect(
      withComment?.type === "note:updated" && withComment.note.comments,
    ).toEqual([
      { id: COMMENT_ID, body: "補足です", createdAt: "now", mine: true },
    ]);
  });
});
