"use client";

import { ArrowUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
import styles from "./free-board-composer.module.css";

export type FreeBoardComposerProps = {
  // 書いた文を板に出す。出せなかったときは null を返し、欄に文を残す。
  onAdd: (content: string) => string | null;
  disabled: boolean;
  // サーバーの返事待ちの間 true。返事が来て作れた付箋の受領が届かなければ、書いた文を戻す。
  pending?: boolean;
  receipt?: { operationId: string; noteId: string };
};

// フリーボードで付箋を書く欄。書いて Enter で、すぐ全員の板に出る。置き場所はアプリが決める。
// 付箋に名前は出さない（ADR 0037 の「全員が同じ」に合わせ、誰が書いたかで見え方を変えない）。
export function FreeBoardComposer({
  onAdd,
  disabled,
  pending = false,
  receipt,
}: FreeBoardComposerProps) {
  const t = useTranslations("app.freeBoard.composer");
  const [value, setValue] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();
  const content = value.trim();
  const sent = useRef<{ operationId: string; content: string } | null>(null);
  const wasPending = useRef(pending);

  useEffect(() => {
    const settled = wasPending.current && !pending;
    wasPending.current = pending;
    const last = sent.current;
    if (!settled || !last) return;
    sent.current = null;
    if (receipt?.operationId === last.operationId) return;
    // 作れなかった。新しく書き始めていなければ、書いた文を欄に戻す。
    setValue((current) => (current === "" ? last.content : current));
  }, [pending, receipt]);

  function post(): void {
    if (disabled || content === "") return;
    const operationId = onAdd(content);
    if (operationId === null) return;
    sent.current = { operationId, content };
    setValue("");
    input.current?.focus();
  }

  return (
    <form
      className={`${styles.composer} board-hud`}
      data-testid="free-board-composer"
      onSubmit={(event) => {
        event.preventDefault();
        post();
      }}
    >
      <label htmlFor={inputId} className="sr-only">
        {t("label")}
      </label>
      <textarea
        ref={input}
        id={inputId}
        rows={1}
        className={styles.input}
        value={value}
        maxLength={NOTE_CONTENT_MAX_LENGTH}
        placeholder={t("placeholder")}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key !== "Enter" ||
            event.shiftKey ||
            event.nativeEvent.isComposing ||
            event.keyCode === 229
          )
            return;
          event.preventDefault();
          post();
        }}
      />
      <button
        type="submit"
        className={styles.submit}
        aria-label={t("submit")}
        disabled={disabled || content === ""}
      >
        <ArrowUp aria-hidden />
      </button>
    </form>
  );
}
