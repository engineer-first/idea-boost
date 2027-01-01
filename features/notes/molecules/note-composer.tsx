"use client";

import { useTranslations } from "next-intl";
import {
  lazy,
  type ReactNode,
  type RefObject,
  Suspense,
  useEffect,
  useState,
} from "react";
import { NOTE_CONTENT_MAX_LENGTH } from "@/contracts/room-protocol";
import { cn } from "@/lib/utils";
import { hasLocalSpeechRecognition } from "../logic/local-speech-recognition";
import type { NoteComposerState } from "../logic/use-note-composer";
import { canUseMicrophone } from "../logic/voice-microphone";
import { useVoiceInputSetting } from "./voice-input-setting";

// マイクは押す人のブラウザでだけ使うので、初回表示の JS に含めず後から読み込む。
const VoiceInputControl = lazy(() =>
  import("./voice-input-control").then((module) => ({
    default: module.VoiceInputControl,
  })),
);

const composerTextLayout =
  "col-start-1 row-start-1 min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] px-4 py-4 text-base leading-6";

/**
 * 声で書けるか。このブラウザで使えるかは開いた後に調べる。
 * 欄が出直すたびに調べ直してマイクが遅れて出ないよう、欄を置く側で持つ。
 */
export function useComposerVoiceInput(): {
  available: boolean;
  endpoint: string | null;
} {
  const setting = useVoiceInputSetting();
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    if (setting.enabled)
      setSupported(
        (setting.endpoint !== null && canUseMicrophone()) ||
          hasLocalSpeechRecognition(),
      );
  }, [setting]);
  return {
    available: setting.enabled && supported,
    endpoint: setting.endpoint,
  };
}

/** マイ付箋を書く欄。Enter で付箋になる。使えるブラウザでは、右にマイクを出す。 */
export function NoteComposer({
  composer,
  voiceInput,
  textareaRef,
  helpId,
  disabled,
  editingDisabled,
  writesQuestion,
  compact,
  className,
}: {
  composer: NoteComposerState;
  voiceInput: ReturnType<typeof useComposerVoiceInput>;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /** 書き方の説明（Enter で追加など）の id。 */
  helpId: string;
  disabled: boolean;
  editingDisabled: boolean;
  /** 問いを書くステップ。薄い字を、問いの形の誘いにする。 */
  writesQuestion: boolean;
  /** 1 行の高さに畳むか。 */
  compact: boolean;
  className?: string;
}): ReactNode {
  const t = useTranslations("app.boardPrivateNotes");
  return (
    <div
      className={cn(
        "grid w-full grid-rows-[minmax(0,1fr)] overflow-hidden rounded-md bg-muted/60 ring-1 ring-border/80 transition-[background-color,box-shadow] duration-150 focus-within:bg-background focus-within:outline-1 focus-within:outline-primary/70 focus-within:ring-4 focus-within:ring-primary/12 motion-reduce:transition-none",
        compact ? "h-10 min-w-0" : "min-h-14 max-h-32",
        voiceInput.available && "grid-cols-[minmax(0,1fr)_auto]",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className={cn(composerTextLayout, "invisible overflow-hidden")}
      >
        {/* 末尾の改行の後にも1行分の高さを確保する。 */}
        {composer.value}
        {composer.interimTail ? (
          <span className="visible text-muted-foreground">
            {composer.interimTail}
          </span>
        ) : null}
        {"\u200b"}
      </div>
      <textarea
        ref={textareaRef}
        aria-label={t("inputLabel")}
        aria-describedby={helpId}
        autoCapitalize="sentences"
        data-private-note-composer="true"
        // 回線が切れている間も書ける。止めるのは付箋にする所（Enter）だけ。
        disabled={editingDisabled}
        maxLength={NOTE_CONTENT_MAX_LENGTH}
        onChange={(event) => composer.onChange(event.currentTarget.value)}
        onCompositionStart={composer.onCompositionStart}
        onCompositionEnd={composer.onCompositionEnd}
        onBlur={composer.onBlur}
        onKeyDown={composer.onKeyDown}
        placeholder={
          composer.interimTail
            ? undefined
            : t(writesQuestion ? "questionPlaceholder" : "placeholder")
        }
        rows={1}
        value={composer.value}
        className={cn(
          composerTextLayout,
          "size-full min-h-0 resize-none bg-transparent placeholder:text-muted-foreground focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50",
          // 右にマイクの知らせが出て狭くなっても、見本の文を折り返して切らない。
          compact &&
            "px-3 py-2 placeholder-shown:overflow-hidden placeholder-shown:whitespace-nowrap",
        )}
      />
      {voiceInput.available ? (
        <Suspense fallback={null}>
          <VoiceInputControl
            endpoint={voiceInput.endpoint}
            onText={composer.onVoiceText}
            onInterim={composer.onVoiceInterim}
            // 押した後も入力欄で直せるよう、書く場所へ戻す。
            onPressed={() => textareaRef.current?.focus()}
            disabled={disabled || editingDisabled}
            className={cn(
              "col-start-2 row-start-1 pe-1.5",
              compact ? "self-center" : "self-end pb-1.5",
            )}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
