"use client";

import { ArrowUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
import styles from "./free-board-composer.module.css";

export type FreeBoardComposerProps = {
  // 書いた文を板に出す。出せなかったときは null を返し、欄に文を残す。
  onAdd: (content: string) => string | null;
  disabled: boolean;
};

// フリーボードで付箋を書く欄。書いて Enter で、すぐ全員の板に出る。置き場所はアプリが決める。
// 付箋に名前は出さない（ADR 0037 の「全員が同じ」に合わせ、誰が書いたかで見え方を変えない）。
export function FreeBoardComposer({ onAdd, disabled }: FreeBoardComposerProps) {
  const t = useTranslations("app.freeBoard.composer");
  const [value, setValue] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();
  const content = value.trim();

  function post(): void {
    if (disabled || content === "") return;
    if (onAdd(content) === null) return;
    setValue("");
    input.current?.focus();
  }

  return (
    <form
      className={`${styles.composer} board-hud`}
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
