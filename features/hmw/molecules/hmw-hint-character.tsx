"use client";

import { ArrowRight, Lightbulb, PencilLine, RefreshCw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollRegion } from "@/components/ui/scroll-region";
import { getNoteHeight, NOTE_DEFAULT_FONT_SIZE } from "@/contracts/board";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  buildHmwHintQuestion,
  HMW_HINT_GROUPS,
  localizeHmwHint,
} from "../logic/hmw-hints";
import styles from "./hmw-hint-character.module.css";

export type HmwHintCharacterProps = {
  /** ヒントを差し出すキャラクターの絵。盤面に 1 匹だけ居るよう、盤面側から渡す。 */
  character?: ReactNode;
  decidedIssue: string | null;
  onUseQuestion: (question: string) => void;
  disabled?: boolean;
  pending?: boolean;
  showNudge?: boolean;
  hasBeenShown?: boolean;
  onHintOpen?: () => void;
  availableHeight?: number;
  /** 最初に見せる3語の組。付け直されても、使った組の続きから見せるために受け取る。 */
  initialGroupIndex?: number;
  onFadeOutComplete?: (nextGroupIndex: number) => void;
};

// 文章量に合わせて伸びても、ふくらみのある雲の輪郭を保つ。
function ThoughtCloud() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 250"
      preserveAspectRatio="none"
      className={styles.cloudShape}
    >
      <path d="M66 210C30 217 5 189 15 160C-1 140 4 111 25 96C11 65 38 36 73 43C81 10 124 1 150 26C173 4 215 5 237 28C268 8 307 22 314 48C349 34 381 59 376 89C405 104 406 140 383 160C396 192 366 222 333 212C315 241 275 248 250 224C227 247 184 247 165 226C133 250 91 237 86 214C79 216 72 214 66 210Z" />
    </svg>
  );
}

export function HmwHintCharacter({
  character,
  decidedIssue,
  onUseQuestion,
  disabled = false,
  pending = false,
  showNudge = false,
  onHintOpen,
  availableHeight,
  initialGroupIndex = 0,
  onFadeOutComplete,
}: HmwHintCharacterProps) {
  const t = useTranslations("app.hmwHint");
  const locale = useLocale() === "en" ? "en" : "ja";
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [groupIndex, setGroupIndex] = useState(initialGroupIndex);
  const [selection, setSelection] = useState<{
    issue: string | null;
    question: string;
  } | null>(null);
  const queuedQuestion = useRef<string | null>(null);
  const questionRef = useRef<HTMLElement>(null);
  const firstWordRef = useRef<HTMLButtonElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [writing, setWriting] = useState(false);
  const question = selection?.issue === decidedIssue ? selection.question : "";
  const tooLong = question.length > NOTE_CONTENT_MAX_LENGTH;
  const hasIssue = Boolean(decidedIssue?.trim());
  // 困った人だけが開けばよいので、閉じている間は小さな入口だけを常に出す。
  const teaserVisible = !open && !writing;

  useEffect(
    () => () => {
      queuedQuestion.current = null;
    },
    [],
  );
  useEffect(() => {
    if (!writing || pending) return;
    const timeout = window.setTimeout(() => {
      setWriting(false);
      onFadeOutComplete?.(groupIndex);
    }, 1400);
    return () => window.clearTimeout(timeout);
  }, [writing, pending, groupIndex, onFadeOutComplete]);
  useEffect(() => {
    if (!open) return;
    const target = question ? questionRef.current : firstWordRef.current;
    target?.focus({ preventScroll: true });
  }, [open, question]);

  const showNextWords = () =>
    setGroupIndex((index) => (index + 1) % HMW_HINT_GROUPS.length);

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setSelection(null);
      setSubmitting(false);
      setWriting(false);
      onHintOpen?.();
      if (!open) captureHint("open");
    }
  };

  return (
    <div
      className={styles.character}
      data-testid="hmw-hint-character"
      data-engaged={open || writing}
      data-nudge={showNudge}
      data-writing={writing}
      data-expanded={open}
    >
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={submitting}
            aria-label={t("open")}
            className={styles.trigger}
          >
            <span className={styles.characterHalo} aria-hidden="true" />
            <span className={styles.characterImage}>{character}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          sideOffset={-92}
          data-stage={question ? "question" : "words"}
          data-compact={
            (availableHeight !== undefined && availableHeight < 180) ||
            undefined
          }
          style={
            availableHeight === undefined
              ? undefined
              : ({
                  "--hmw-cloud-max-height": `${availableHeight}px`,
                } as CSSProperties)
          }
          collisionPadding={12}
          aria-labelledby={titleId}
          // 雲が自分で動くので、共通の面の出方（surface-motion.module.css）は止める。あちらは
          // レイヤーの外にあるため ! が要る。閉じる動きが残ると、付箋の追加もその分遅れる。
          className={`${styles.popover} rounded-none border-0 bg-transparent p-0 shadow-none transition-none! animate-none!`}
          onOpenAutoFocus={(event) => {
            if (!firstWordRef.current) return;
            event.preventDefault();
            firstWordRef.current.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            const text = queuedQuestion.current;
            if (text === null) return;
            event.preventDefault();
            queuedQuestion.current = null;
            setSubmitting(false);
            // 吹き出しを閉じた後に追加し、新規本文へfocusする既存経路へ渡す。
            onUseQuestion(text);
          }}
        >
          <h2 id={titleId} className="sr-only">
            {t("title")}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={styles.cloudClose}
            aria-label={t("close")}
            onClick={() => setOpen(false)}
          >
            <X aria-hidden="true" />
          </Button>
          <div className={styles.cloudEntrance}>
            <div
              className={styles.cloud}
              data-stage={question ? "question" : "words"}
              data-testid="hmw-thought-cloud"
            >
              <ThoughtCloud />
              {hasIssue ? (
                question ? (
                  <div className={styles.example}>
                    <p className={styles.cloudCaption}>
                      {t("questionCaption")}
                    </p>
                    <ScrollRegion
                      ref={questionRef}
                      aria-label={t("questionExample")}
                      className={styles.question}
                      // 採用後に作られる付箋と同じ高さで見せ、書き出し後の見た目を先に伝える。
                      style={{
                        height: getNoteHeight(question, NOTE_DEFAULT_FONT_SIZE),
                      }}
                    >
                      <p>{question}</p>
                    </ScrollRegion>
                    {tooLong ? (
                      <p role="alert" className={styles.error}>
                        {t("tooLong", { max: NOTE_CONTENT_MAX_LENGTH })}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div className={styles.wordsContent}>
                    <p className={styles.cloudCaption}>{t("wordsCaption")}</p>
                    <fieldset aria-label={t("words")} className={styles.words}>
                      {HMW_HINT_GROUPS[groupIndex].map((definition, index) => {
                        const hint = localizeHmwHint(definition, locale);
                        return (
                          <button
                            key={hint.id}
                            ref={index === 0 ? firstWordRef : undefined}
                            type="button"
                            className={styles.word}
                            onClick={() => {
                              captureHint("word", hint.id);
                              const text = buildHmwHintQuestion(
                                decidedIssue,
                                hint,
                              );
                              if (text)
                                setSelection({
                                  issue: decidedIssue,
                                  question: text,
                                });
                            }}
                          >
                            {hint.word}
                          </button>
                        );
                      })}
                    </fieldset>
                  </div>
                )
              ) : (
                <p role="status" className={styles.missingIssue}>
                  {t("missingIssue")}
                </p>
              )}
              <span aria-hidden="true" className={styles.thoughtTrail} />
            </div>
          </div>
          <div
            className={styles.characterChoices}
            data-stage={question ? "question" : "words"}
          >
            {question ? (
              <>
                <Button
                  type="button"
                  className={styles.chooseQuestion}
                  disabled={disabled || pending || submitting || tooLong}
                  onClick={() => {
                    if (submitting) return;
                    captureHint("use");
                    queuedQuestion.current = question;
                    setSubmitting(true);
                    setWriting(true);
                    showNextWords();
                    setOpen(false);
                  }}
                >
                  <PencilLine aria-hidden="true" />
                  {t("useQuestion")}
                  <ArrowRight aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={styles.chooseAgain}
                  onClick={() => setSelection(null)}
                >
                  {t("chooseAnother")}
                </Button>
              </>
            ) : hasIssue ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={styles.otherWords}
                onClick={() => {
                  showNextWords();
                  setSelection(null);
                }}
              >
                <RefreshCw aria-hidden="true" />
                {t("otherThree")}
              </Button>
            ) : null}
          </div>
        </PopoverContent>
      </Popover>
      {teaserVisible ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={styles.teaser}
          data-testid="hmw-hint-nudge"
          aria-haspopup="dialog"
          aria-expanded={false}
          onClick={() => handleOpenChange(true)}
        >
          <Lightbulb aria-hidden="true" />
          {t("title")}
        </Button>
      ) : null}
      {writing ? (
        <div className={styles.writing}>
          <div className={styles.writingPaper} aria-hidden="true">
            <span />
            <span />
            <span />
            <PencilLine className={styles.pencil} />
          </div>
          <span role="status">{t("writing")}</span>
        </div>
      ) : null}
    </div>
  );
}

/** 問いのヒントを使った数。ワードは種類名（id）だけを送り、課題や問いの文は送らない。 */
function captureHint(action: "open" | "word" | "use", starter?: string): void {
  void captureAnalyticsEvent("writing_hint_used", {
    hint: "hmw-character",
    action,
    ...(starter === undefined ? {} : { starter }),
  });
}
