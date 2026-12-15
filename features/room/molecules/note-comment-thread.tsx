"use client";

import { SendHorizontal, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import {
  NOTE_COMMENT_MAX_LENGTH,
  NOTE_COMMENTS_PER_NOTE_MAX,
  type NoteComment,
} from "@/contracts/note-comment";

export type NoteCommentThreadProps = {
  comments: readonly NoteComment[];
  /** 書ける所（書く・共有のステップ以外）で、つながっている間だけ true。 */
  canWrite: boolean;
  onAdd?: (body: string) => void;
  onDelete?: (commentId: string) => void;
  /** 開いたらすぐ書けるよう、欄にフォーカスを入れる（コメントの道具で付箋を押したとき）。 */
  autoFocus?: boolean;
};

// 付箋のコメントの中身（ADR 0068）。書いた順に本文だけを並べ、誰が書いたかは出さない
// （名前・アイコン・色・時刻を持たない）。自分のコメントにだけ消すボタンが付く。
export function NoteCommentThread({
  comments,
  canWrite,
  onAdd,
  onDelete,
  autoFocus = false,
}: NoteCommentThreadProps) {
  const t = useTranslations("app.boardCanvas");
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const body = draft.trim();
  const full = comments.length >= NOTE_COMMENTS_PER_NOTE_MAX;
  // 新しいコメントは下に足す。届いたら下端まで送り、書いた物が見えるようにする。
  const count = comments.length;
  useEffect(() => {
    if (count === 0) return;
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [count]);
  useEffect(() => {
    if (autoFocus) inputRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  function submit(): void {
    if (!body) return;
    onAdd?.(body);
    setDraft("");
  }

  return (
    <div className="flex min-h-0 flex-col gap-2">
      {comments.length > 0 ? (
        <ul
          ref={listRef}
          aria-label={t("commentList")}
          className="flex min-h-0 flex-col gap-1.5 overflow-y-auto overscroll-contain"
        >
          {comments.map((comment) => (
            <li
              key={comment.id}
              className="flex items-start gap-1 rounded-lg bg-secondary py-1.5 pr-1 pl-2.5"
            >
              <p className="min-w-0 flex-1 py-0.5 text-sm leading-5 wrap-anywhere whitespace-pre-wrap">
                {comment.body}
              </p>
              {canWrite && comment.mine && onDelete ? (
                <Hint label={t("commentDelete")}>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={t("commentDelete")}
                    // 指でも押しやすいよう、見た目は小さいまま当たりを広げる。
                    className="relative text-muted-foreground before:absolute before:-inset-2 before:content-['']"
                    onClick={() => onDelete(comment.id)}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </Hint>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {!canWrite ? null : full ? (
        <p className="text-xs text-muted-foreground">
          {t("commentLimit", { max: NOTE_COMMENTS_PER_NOTE_MAX })}
        </p>
      ) : (
        <div className="flex shrink-0 items-end gap-1.5">
          <textarea
            ref={inputRef}
            aria-label={t("commentInput")}
            placeholder={t("commentPlaceholder")}
            value={draft}
            rows={1}
            maxLength={NOTE_COMMENT_MAX_LENGTH}
            className="max-h-32 min-h-9 w-full min-w-0 flex-1 resize-none field-sizing-content rounded-md border border-input bg-background px-2.5 py-1.5 text-base leading-6 placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key !== "Enter" ||
                event.shiftKey ||
                event.nativeEvent.isComposing
              )
                return;
              event.preventDefault();
              submit();
            }}
          />
          <Hint label={t("commentSend")}>
            <Button
              type="button"
              size="icon-lg"
              aria-label={t("commentSend")}
              disabled={!body}
              onClick={submit}
            >
              <SendHorizontal aria-hidden="true" />
            </Button>
          </Hint>
        </div>
      )}
    </div>
  );
}
