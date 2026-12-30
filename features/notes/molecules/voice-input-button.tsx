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
  /** 声をサーバーへ送ることを伝える文を出すか。 */
  showSendingNotice?: boolean;
  disabled?: boolean;
  onToggle: () => void;
  className?: string;
};

/** 波の棒ごとの動きのずれ。負の値で、出た瞬間からばらけて動く。 */
const WAVE_DELAYS_MS = [-900, -300, -600, -150];

// マイ付箋の入力欄の右端に置くマイク。押すと聞き始め、もう一度押すと止める。
// 聞いている間は動く波と赤いマイクで、マイクが開いていることを必ず見せる。文字は読み上げだけに渡す。
export function VoiceInputButton({
  ref,
  status,
  error,
  canRetryOnLimit = false,
  sendsVoice = false,
  showSendingNotice = false,
  disabled = false,
  onToggle,
  className,
}: VoiceInputButtonProps) {
  const t = useTranslations("app.boardPrivateNotes.voice");
  const listening = status === "listening";
  const preparing = status === "preparing";
  // マイクは止まり、文字になるのを待っている。続けて話すために、もう一度押せる。
  const finishing = status === "finishing";
  const errorMessage =
    !error || listening || preparing
      ? null
      : error === "limit" && canRetryOnLimit
        ? t("limitRetry")
        : t(error);
  const progress = listening
    ? t("listening")
    : preparing
      ? t("preparing")
      : finishing
        ? t("finishing")
        : null;
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      {/* 目で読ませる文は、声を送る知らせと失敗だけ。ほかの状態は形で見せ、文は読み上げだけで伝える。 */}
      <span aria-live="polite" className="text-xs whitespace-nowrap">
        {showSendingNotice ? (
          <span className="text-foreground">{t("sendingNotice")}</span>
        ) : null}
        {errorMessage ? (
          <span className="text-danger-text">{errorMessage}</span>
        ) : progress ? (
          <span className="sr-only">{progress}</span>
        ) : null}
      </span>
      {listening ? (
        <span aria-hidden className="flex h-4 items-center gap-0.5">
          {WAVE_DELAYS_MS.map((delay) => (
            <span
              key={delay}
              style={{ animationDelay: `${delay}ms` }}
              className="h-full w-0.5 scale-y-50 rounded-full bg-destructive motion-safe:animate-voice-wave"
            />
          ))}
        </span>
      ) : null}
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
              "bg-danger-soft text-danger-text ring-1 ring-destructive/40 hover:bg-danger-soft hover:text-danger-text",
          )}
        >
          {/* 声が届いていることを、声の大きさで広がる輪で見せる。 */}
          {listening ? (
            <span
              aria-hidden
              className="absolute inset-0 scale-[calc(1+var(--voice-level,0)*0.5)] rounded-full bg-destructive/20 transition-transform duration-100 motion-reduce:hidden"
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
              className="absolute top-1 right-1 size-2 rounded-full bg-destructive motion-safe:animate-pulse"
            />
          ) : null}
        </button>
      </Hint>
    </div>
  );
}
