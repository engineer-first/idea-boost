"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef } from "react";
import { cn } from "@/lib/utils";
import type { TouchScreenControls } from "../logic/use-touch-screens";

type Props = {
  /** 文 1 つを指す鍵（contracts/touch-screen-ops.ts）。 */
  textKey: string;
  /** 今の文。自分の書きかけも入っている。 */
  value: string;
  /** 読み上げの名前。 */
  label: string;
  maxLength: number;
  /** 改行できる文。 */
  multiline?: boolean;
  disabled?: boolean;
  controls: Pick<
    TouchScreenControls,
    | "focusText"
    | "typeText"
    | "blurText"
    | "resolveText"
    | "writing"
    | "refused"
  >;
  className?: string;
};

/**
 * 触れる画面案の中の文 1 つ。押すとその場で書き直せる。書きかけの文は useTouchScreens が持つ。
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
  const composing = useRef(false);
  const taken = controls.writing.includes(textKey);
  // 画面を切り替えて欄が無くなっても、書いた文を送って印を外す。
  const leave = useEffectEvent(() => controls.blurText(textKey));
  useEffect(() => () => leave(), []);

  return (
    <span className={cn("relative grid min-w-0", className)}>
      {/* 文の長さに合わせて欄が伸びるよう、同じ文を後ろに敷く。 */}
      <span
        aria-hidden="true"
        className="invisible col-start-1 row-start-1 whitespace-pre-wrap wrap-anywhere px-1.5 py-1"
      >
        {`${value || t("empty")}\u200b`}
      </span>
      <textarea
        aria-label={taken ? t("taken", { name: label }) : label}
        className={cn(
          "col-start-1 row-start-1 size-full resize-none overflow-hidden rounded-md bg-transparent px-1.5 py-1 wrap-anywhere text-inherit outline-none [text-align:inherit] placeholder:text-current placeholder:opacity-60",
          "hover:ring-1 hover:ring-line-strong focus:ring-2 focus:ring-ring read-only:hover:ring-0",
          taken && "ring-1 ring-line-strong hover:ring-1",
        )}
        rows={1}
        cols={1}
        maxLength={maxLength}
        placeholder={t("empty")}
        readOnly={disabled || taken}
        value={value}
        onFocus={() => controls.focusText(textKey)}
        onChange={(event) =>
          controls.typeText(
            textKey,
            multiline
              ? event.target.value
              : event.target.value.replaceAll("\n", " "),
            composing.current,
          )
        }
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={(event) => {
          composing.current = false;
          controls.typeText(textKey, event.currentTarget.value, false);
        }}
        onBlur={() => {
          composing.current = false;
          controls.blurText(textKey);
        }}
        onKeyDown={(event) => {
          // 日本語の変換を決める Enter・取り消す Escape では終えない（Safari は変換の後に 229 で届く）。
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Escape" || (event.key === "Enter" && !multiline)) {
            // 盤面の Escape（選ぶのをやめる）は、defaultPrevented を見て何もしない。
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.blur();
          }
        }}
      />
      {taken ? (
        <Pencil
          aria-hidden="true"
          className="absolute -top-1.5 -right-1.5 size-4 rounded-full bg-card p-0.5 text-muted-foreground motion-safe:animate-pulse"
        />
      ) : null}
      {controls.refused.includes(textKey) ? (
        <span
          role="status"
          className="flex flex-wrap items-center gap-x-3 px-1.5 text-left text-xs font-normal text-warning"
        >
          {t("refused")}
          {[true, false].map((mine) => (
            <button
              key={String(mine)}
              type="button"
              className="min-h-8 cursor-pointer font-bold text-foreground underline pointer-coarse:min-h-11"
              onClick={() => controls.resolveText(textKey, mine)}
            >
              {mine ? t("keepMine") : t("useCurrent")}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}
