"use client";

import { LoaderCircle, Mic } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Ref } from "react";
import { Hint } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type {
  ActiveVoiceInputStatus,
  VoiceInputError,
} from "../logic/use-voice-input";

export type VoiceInputButtonProps = {
  /** 声の大きさ（--voice-level。0〜1）を書き込む先。 */
  ref?: Ref<HTMLButtonElement>;
  status: ActiveVoiceInputStatus;
  error: VoiceInputError | null;
  /** 今日の上限に達しても、もう一度押せば端末の中で続けられる。 */
  canRetryOnLimit?: boolean;
  /** 押すと声をサーバーへ送るか。説明を事実に合わせる。 */
  sendsVoice?: boolean;
  disabled?: boolean;
  onToggle: () => void;
  className?: string;
};

// マイ付箋の入力欄の右端に置くマイク。押すと聞き始め、もう一度押すと止める。
// 聞いている間は赤い点と「聞いています」を出し、マイクが開いていることを必ず見せる。
export function VoiceInputButton({
  ref,
  status,
  error,
  canRetryOnLimit = false,
  sendsVoice = false,
  disabled = false,
  onToggle,
  className,
}: VoiceInputButtonProps) {
  const t = useTranslations("app.boardPrivateNotes.voice");
  const listening = status === "listening";
  const preparing = status === "preparing";
  // マイクは止まり、文字になるのを待っている。続けて話すために、もう一度押せる。
  const finishing = status === "finishing";
  const message = listening
    ? t("listening")
    : preparing
      ? t("preparing")
      : error === "limit" && canRetryOnLimit
        ? t("limitRetry")
        : error
          ? t(error)
          : null;
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      {/* 状態の文は読み上げでも伝える。聞いている間・失敗した時だけ出す。 */}
      <span
        aria-live="polite"
        className={cn(
          "text-xs whitespace-nowrap",
          // 赤い文字は失敗だけ。聞いている間はボタンの赤い印で示し、文は普通の色にする。
          error && !listening && !preparing
            ? "text-danger-text"
            : listening
              ? "text-foreground"
              : "text-muted-foreground",
          !message && "sr-only",
        )}
      >
        {message ?? (finishing ? t("finishing") : null)}
      </span>
      <Hint
        label={
          listening || preparing
            ? t("stop")
            : t(sendsVoice ? "hintSending" : "hint")
        }
      >
        <button
          ref={ref}
          type="button"
          aria-label={t("label")}
          // 準備中も押すと取り消せるので、聞いている間と同じく押した状態として示す。
          aria-pressed={listening || preparing}
          disabled={disabled}
          onClick={onToggle}
          className={cn(
            "relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
            listening &&
              "bg-danger-soft text-danger-text ring-1 ring-danger/40 hover:bg-danger-soft hover:text-danger-text",
          )}
        >
          {/* 声が届いていることを、声の大きさで広がる輪で見せる。 */}
          {listening ? (
            <span
              aria-hidden
              className="absolute inset-0 scale-[calc(1+var(--voice-level,0)*0.5)] rounded-full bg-danger/20 transition-transform duration-100 motion-reduce:hidden"
            />
          ) : null}
          {preparing || finishing ? (
            <LoaderCircle
              aria-hidden
              className="size-4 motion-safe:animate-spin"
            />
          ) : (
            <Mic aria-hidden className="size-4" />
          )}
          {listening ? (
            <span
              aria-hidden
              className="absolute top-1 right-1 size-2 rounded-full bg-danger motion-safe:animate-pulse"
            />
          ) : null}
        </button>
      </Hint>
    </div>
  );
}
