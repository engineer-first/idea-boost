"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { TOUCH_WRITING_RENEW_MS } from "@/contracts/touch-screen-ops";
import { cn } from "@/lib/utils";
import type { TouchScreenControls } from "../logic/use-touch-screens";

/** 打つ手を止めてから送るまで。1 文字ごとには送らない。 */
export const TOUCH_WRITE_DELAY_MS = 400;

type Props = {
  /** 文 1 つを指す鍵（contracts/touch-screen-ops.ts）。 */
  textKey: string;
  value: string;
  /** 読み上げの名前。 */
  label: string;
  maxLength: number;
  /** 改行できる文。 */
  multiline?: boolean;
  disabled?: boolean;
  controls: Pick<
    TouchScreenControls,
    "write" | "startWriting" | "finishWriting" | "writing"
  >;
  className?: string;
};

/**
 * 触れる画面案の中の文 1 つ。押すとその場で書き直せる。
 * 書いている間はほかの人に知らせ、ほかの人が書いている文は読めるまま、書けなくする。
 */
export function TouchText({
  textKey,
  value,
  label,
  maxLength,
  multiline = false,
  disabled = false,
  controls,
  className,
}: Props) {
  const t = useTranslations("app.touchScreen");
  // 書きかけの文。届いた文で消さないよう、書き終えて送れるまで手元に持つ。
  const [draft, setDraft] = useState<string | null>(null);
  const writing = useRef<{ before: string; draft: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const renew = useRef<ReturnType<typeof setInterval>>(undefined);
  const composing = useRef(false);
  const focused = useRef(false);
  const taken = controls.writing.includes(textKey);

  const flush = useEffectEvent((): boolean => {
    clearTimeout(timer.current);
    const now = writing.current;
    return !now || controls.write(textKey, now.draft);
  });
  const finish = useEffectEvent(() => {
    clearInterval(renew.current);
    const now = writing.current;
    if (!now) return;
    const sent = flush();
    controls.startWriting(null);
    // 送れなかった文は残し、つながり直したら送る。
    if (!sent) return;
    controls.finishWriting(textKey, now.before, now.draft);
    writing.current = null;
    setDraft(null);
  });
  // つながり直したとき、切れている間に書いた文を送る。
  const resume = useEffectEvent(() => {
    if (!writing.current) return;
    if (focused.current) {
      controls.startWriting(textKey);
      flush();
    } else finish();
  });
  useEffect(() => {
    if (!disabled) resume();
  }, [disabled]);
  // 画面を切り替えて欄が無くなっても、書いた文を送ってから離れる。
  useEffect(() => () => finish(), []);

  return (
    <span className={cn("relative grid min-w-0", className)}>
      {/* 文の長さに合わせて欄が伸びるよう、同じ文を後ろに敷く。 */}
      <span
        aria-hidden="true"
        className="invisible col-start-1 row-start-1 whitespace-pre-wrap wrap-anywhere px-1.5 py-1"
      >
        {`${(draft ?? value) || t("empty")}\u200b`}
      </span>
      <textarea
        aria-label={taken ? t("taken", { name: label }) : label}
        className={cn(
          "col-start-1 row-start-1 size-full resize-none overflow-hidden rounded-md bg-transparent px-1.5 py-1 wrap-anywhere text-inherit outline-none [text-align:inherit] placeholder:text-current placeholder:opacity-60",
          "hover:ring-1 hover:ring-line-strong focus:ring-2 focus:ring-state-select read-only:hover:ring-0",
          taken && "ring-1 ring-ai-seat hover:ring-1",
        )}
        rows={1}
        cols={1}
        maxLength={maxLength}
        placeholder={t("empty")}
        readOnly={disabled || taken}
        value={draft ?? value}
        onFocus={() => {
          focused.current = true;
          if (disabled || taken) return;
          writing.current ??= { before: value, draft: value };
          controls.startWriting(textKey);
          clearInterval(renew.current);
          renew.current = setInterval(
            () => controls.startWriting(textKey),
            TOUCH_WRITING_RENEW_MS,
          );
        }}
        onChange={(event) => {
          const next = multiline
            ? event.target.value
            : event.target.value.replaceAll("\n", " ");
          writing.current ??= { before: value, draft: value };
          writing.current.draft = next;
          setDraft(next);
          clearTimeout(timer.current);
          if (!composing.current)
            timer.current = setTimeout(flush, TOUCH_WRITE_DELAY_MS);
        }}
        onCompositionStart={() => {
          composing.current = true;
          clearTimeout(timer.current);
        }}
        onCompositionEnd={() => {
          composing.current = false;
          timer.current = setTimeout(flush, TOUCH_WRITE_DELAY_MS);
        }}
        onBlur={() => {
          focused.current = false;
          composing.current = false;
          finish();
        }}
        onKeyDown={(event) => {
          // 日本語の変換を決める Enter・取り消す Escape では終えない（Safari は変換の後に 229 で届く）。
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Escape" || (event.key === "Enter" && !multiline)) {
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.blur();
          }
        }}
      />
      {taken ? (
        <Pencil
          aria-hidden="true"
          className="absolute -top-1.5 -right-1.5 size-4 rounded-full bg-card p-0.5 text-ai-seat motion-safe:animate-pulse"
        />
      ) : null}
    </span>
  );
}
