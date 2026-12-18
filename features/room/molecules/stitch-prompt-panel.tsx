"use client";

import {
  CircleCheck,
  Copy,
  ExternalLink,
  LoaderCircle,
  Lock,
  Sparkles,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { AppLocale } from "@/contracts/app-locale";
import {
  STITCH_PROMPT_DRAFT_MAX,
  type StitchPromptExamples,
} from "@/contracts/stitch-prompt";
import {
  STITCH_URL,
  type StitchPromptBlank,
  splitStitchPromptBlanks,
  stitchPromptBlankRange,
} from "../logic/stitch-prompt";
import { usePhoneBoard } from "../logic/use-wide-board";

export type StitchPromptPanelProps = {
  text: string;
  openBlanks: readonly StitchPromptBlank[];
  /** null は AI を使えない環境。例の欄を出さない。 */
  examples: StitchPromptExamples | null;
  requesting: boolean;
  disabled?: boolean;
  /** AI を使えない環境でコピーできた。 */
  copied?: boolean;
  copyFailed: boolean;
  openBlocked: boolean;
  /** 自分の AI との壁打ち（ADR 0057）。欄の下に置く。 */
  assist?: ReactNode;
  /** 自分の AI の答えを待つ間は、欄の文を書き換えない（答えが入る所なので）。 */
  editorLocked?: boolean;
  onTextChange: (text: string) => void;
  /** 欄から離れたら、待たずに下書きを送る。 */
  onSaveNow?: () => void;
  onRequestExamples: () => void;
  onFillBlank: (blank: StitchPromptBlank) => void;
  onCopyAndOpen: () => void;
  onClose: () => void;
};

// 欄と、その下に敷く印の層で文字の並びをそろえる。
const EDITOR_TEXT =
  "px-3 py-2 text-base leading-7 break-words whitespace-pre-wrap [overflow-wrap:anywhere] [scrollbar-gutter:stable]";

/**
 * 続きのキャンバスの右の欄（スマホ縦は下から出す）。決めた内容から組み立てた依頼文の雛形を、
 * 自分だけの下書きとしてそのまま書き換える。埋める所は黄色の印で示し、押すとその所を選ぶ。
 */
export function StitchPromptPanel({
  text,
  openBlanks,
  examples,
  requesting,
  disabled = false,
  copied = false,
  copyFailed,
  openBlocked,
  assist,
  editorLocked = false,
  onTextChange,
  onSaveNow,
  onRequestExamples,
  onFillBlank,
  onCopyAndOpen,
  onClose,
}: StitchPromptPanelProps) {
  const t = useTranslations("app.stitchPrompt");
  const locale: AppLocale = useLocale() === "en" ? "en" : "ja";
  const titleId = useId();
  const editor = useRef<HTMLTextAreaElement>(null);
  const marks = useRef<HTMLDivElement>(null);
  const ready = examples?.status === "ready" ? examples : null;
  // スマホ縦では画面を切り取るキーが無いので、撮った画面を「画像」から置く案内にする。
  const phone = usePhoneBoard();
  // AI を使えない環境では外の AI（Stitch）へ移らず、コピーだけにする。
  const stitchAvailable = examples !== null;

  const selectBlank = (blank: StitchPromptBlank) => {
    const range = stitchPromptBlankRange(text, blank, locale);
    const area = editor.current;
    if (!range || !area) return;
    area.focus();
    area.setSelectionRange(range.start, range.end);
  };

  return (
    <aside
      aria-labelledby={titleId}
      className="pointer-events-auto fixed top-18 right-3 bottom-3 z-40 flex w-[min(400px,calc(100vw-1.5rem))] flex-col gap-3 overflow-y-auto rounded-2xl border border-border bg-background p-4 shadow-tool max-[639px]:inset-x-0 max-[639px]:top-auto max-[639px]:bottom-0 max-[639px]:h-[min(80dvh,600px)] max-[639px]:w-auto max-[639px]:rounded-b-none"
    >
      <header className="flex items-center gap-2">
        <h2 id={titleId} className="text-base font-bold text-foreground">
          {t("title")}
        </h2>
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          <Lock aria-hidden="true" className="size-3" />
          {t("private")}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="ml-auto"
          aria-label={t("close")}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      </header>

      {/* じっくり読んで書く欄なので、白い面に枠線を付けて文字をはっきり見せる。 */}
      <div className="relative min-h-40 flex-1 overflow-hidden rounded-lg border max-[639px]:min-h-28 border-border bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        <div
          ref={marks}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 overflow-hidden text-transparent ${EDITOR_TEXT}`}
        >
          {splitStitchPromptBlanks(text, locale).map((segment, index) =>
            segment.blank ? (
              <mark
                // 同じ文の中の位置で決まる印なので、順番を key にする。
                // biome-ignore lint/suspicious/noArrayIndexKey: 並びは文から毎回作り直す
                key={index}
                className="rounded-sm bg-(--ib-color-accent)/70 text-transparent"
              >
                {segment.text}
              </mark>
            ) : (
              // biome-ignore lint/suspicious/noArrayIndexKey: 並びは文から毎回作り直す
              <span key={index}>{segment.text}</span>
            ),
          )}
          {/* 最後の改行の後ろも欄と同じ高さにする。 */}
          {"​"}
        </div>
        <textarea
          ref={editor}
          aria-label={t("editor")}
          value={text}
          maxLength={STITCH_PROMPT_DRAFT_MAX}
          disabled={disabled}
          readOnly={editorLocked}
          aria-busy={editorLocked || undefined}
          spellCheck={false}
          onChange={(event) => onTextChange(event.target.value)}
          onBlur={onSaveNow}
          onScroll={(event) => {
            if (marks.current)
              marks.current.scrollTop = event.currentTarget.scrollTop;
          }}
          className={`relative block size-full resize-none bg-transparent text-foreground outline-none read-only:text-muted-foreground disabled:opacity-60 ${EDITOR_TEXT}`}
        />
      </div>

      <section aria-label={t("blanks")} className="flex flex-col gap-2">
        {openBlanks.length === 0 ? (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <CircleCheck aria-hidden="true" className="size-4" />
            {t("allFilled")}
          </p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("blanksHint")}</p>
            <ul
              className={
                // 例を並べるときは 1 行ずつ、名前だけのときは折り返して並べる。
                ready ? "flex flex-col gap-1.5" : "flex flex-wrap gap-1.5"
              }
            >
              {openBlanks.map((blank) => (
                <li key={blank} className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="rounded-full border-(--ib-color-accent) bg-(--ib-color-accent)/40 text-(--ib-color-on-accent) hover:bg-(--ib-color-accent)/70 hover:text-(--ib-color-on-accent)"
                    onClick={() => selectBlank(blank)}
                  >
                    {t(`blank.${blank}`)}
                  </Button>
                  {ready ? (
                    <>
                      <span className="line-clamp-2 min-w-0 flex-1 text-sm text-muted-foreground">
                        {t("example", { text: ready[blank] })}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={disabled || editorLocked}
                        aria-label={t("insertExample", {
                          blank: t(`blank.${blank}`),
                        })}
                        onClick={() => onFillBlank(blank)}
                      >
                        {t("insert")}
                      </Button>
                    </>
                  ) : null}
                </li>
              ))}
            </ul>
            {examples?.status === "idle" ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="self-start"
                disabled={disabled || requesting}
                onClick={onRequestExamples}
              >
                {/* 返事を待つ間はすぐ「例を作っています」に替わるので、ここは押せなくするだけにする。 */}
                <Sparkles aria-hidden="true" className="text-ai" />
                {t("requestExamples")}
              </Button>
            ) : null}
            {examples?.status === "pending" ? (
              <p
                role="status"
                className="flex items-center gap-1.5 text-sm text-muted-foreground"
              >
                <LoaderCircle
                  aria-hidden="true"
                  className="size-4 text-ai motion-safe:animate-spin"
                />
                {t("examplesPending")}
              </p>
            ) : null}
            {examples?.status === "failed" ? (
              <p className="text-sm text-muted-foreground">
                {t("examplesFailed")}
              </p>
            ) : null}
          </>
        )}
      </section>

      {assist}

      <footer className="flex flex-col gap-2 pt-3">
        <Button
          type="button"
          size="lg"
          className="h-11 text-sm font-bold"
          disabled={disabled}
          onClick={onCopyAndOpen}
        >
          {stitchAvailable ? (
            <ExternalLink aria-hidden="true" />
          ) : (
            <Copy aria-hidden="true" />
          )}
          {stitchAvailable ? t("copyAndOpen") : t("copy")}
        </Button>
        {copied ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t("copied")}
          </p>
        ) : null}
        {copyFailed ? (
          <p role="alert" className="text-sm text-danger-text">
            {t("copyFailed")}
          </p>
        ) : null}
        {openBlocked ? (
          <p role="alert" className="text-sm text-foreground">
            {t.rich("openBlocked", {
              link: (chunks) => (
                <a
                  href={STITCH_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-primary underline underline-offset-4"
                >
                  {chunks}
                </a>
              ),
            })}
          </p>
        ) : null}
        {stitchAvailable ? (
          <p className="text-xs leading-5 text-muted-foreground">
            {phone ? t("returnHintPhone") : t("returnHint")}
          </p>
        ) : null}
      </footer>
    </aside>
  );
}
