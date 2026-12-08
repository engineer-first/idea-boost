"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";

// 声で付箋の本文を書く。ブラウザの音声認識（Web Speech API）を端末内だけで動かす（processLocally）。
// 端末内で日本語を認識できないブラウザ（Safari・Firefox・スマホなど）では使えない扱いにし、
// 音声をクラウドの認識へ送る既定の動きには頼らない。音声は保存しない。
// 押したときだけマイクを使い、もう一度押すか上限の時間で止める。

const LANG = "ja-JP";
/** 押し忘れてマイクが開いたままにならないよう、聞き始めてからこの時間で止める。 */
export const VOICE_INPUT_MAX_MS = 60_000;

export type VoiceInputStatus =
  | "unsupported"
  | "checking"
  | "idle"
  | "preparing"
  | "listening";
export type VoiceInputError = "denied" | "failed";

type Availability =
  | "available"
  | "downloadable"
  | "downloading"
  | "unavailable";
type RecognitionOptions = { langs: string[]; processLocally: boolean };

type SpeechAlternative = { transcript: string };
type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<ArrayLike<SpeechAlternative> & { isFinal: boolean }>;
};

type LocalSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type LocalSpeechRecognitionConstructor = {
  new (): LocalSpeechRecognition;
  available?: (options: RecognitionOptions) => Promise<Availability>;
  install?: (options: RecognitionOptions) => Promise<boolean>;
};

const OPTIONS: RecognitionOptions = { langs: [LANG], processLocally: true };

// 端末内の認識（available / install / processLocally）を持つ実装だけを使う。
function getRecognitionConstructor(): LocalSpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const value = (window as unknown as Record<string, unknown>)
    .SpeechRecognition;
  if (typeof value !== "function") return null;
  const recognition = value as LocalSpeechRecognitionConstructor;
  if (
    typeof recognition.available !== "function" ||
    typeof recognition.install !== "function"
  )
    return null;
  return recognition;
}

export function useVoiceInput({
  enabled,
  onText,
}: {
  enabled: boolean;
  /** 確定した文だけを渡す。途中の文は渡さない。 */
  onText: (text: string) => void;
}): {
  status: VoiceInputStatus;
  error: VoiceInputError | null;
  toggle: () => Promise<void>;
} {
  const [status, setStatus] = useState<VoiceInputStatus>(
    enabled ? "checking" : "unsupported",
  );
  const [error, setError] = useState<VoiceInputError | null>(null);
  const recognitionRef = useRef<LocalSpeechRecognition | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const installedRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      setStatus("unsupported");
      return;
    }
    const Recognition = getRecognitionConstructor();
    if (!Recognition?.available) {
      setStatus("unsupported");
      return;
    }
    let cancelled = false;
    // 対応の問い合わせだけで、認識データは取得しない（押したときに install する）。
    Recognition.available(OPTIONS).then(
      (availability) => {
        if (cancelled) return;
        installedRef.current = availability === "available";
        setStatus(availability === "unavailable" ? "unsupported" : "idle");
      },
      () => {
        if (!cancelled) setStatus("unsupported");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  useEffect(
    () => () => {
      clearTimer();
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    },
    [clearTimer],
  );

  const start = useCallback(
    (Recognition: LocalSpeechRecognitionConstructor) => {
      const recognition = new Recognition();
      recognition.lang = LANG;
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.processLocally = true;
      recognition.onstart = () => {
        if (recognitionRef.current !== recognition) return;
        setStatus("listening");
        void captureAnalyticsEvent("voice_input_started", {});
        clearTimer();
        timerRef.current = setTimeout(() => {
          recognition.stop();
        }, VOICE_INPUT_MAX_MS);
      };
      recognition.onresult = (event) => {
        if (recognitionRef.current !== recognition) return;
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (!result?.isFinal) continue;
          const text = result[0]?.transcript.trim();
          if (text) onTextRef.current(text);
        }
      };
      recognition.onerror = (event) => {
        if (recognitionRef.current !== recognition) return;
        if (event.error === "aborted" || event.error === "no-speech") return;
        setError(
          event.error === "not-allowed" || event.error === "audio-capture"
            ? "denied"
            : "failed",
        );
      };
      recognition.onend = () => {
        if (recognitionRef.current !== recognition) return;
        recognitionRef.current = null;
        clearTimer();
        setStatus("idle");
      };
      recognitionRef.current = recognition;
      // マイクの許可を待つ間も、押したことが分かるようにする。
      setStatus("preparing");
      recognition.start();
    },
    [clearTimer],
  );

  const toggle = useCallback(async () => {
    const current = recognitionRef.current;
    if (current) {
      current.stop();
      return;
    }
    const Recognition = getRecognitionConstructor();
    if (!Recognition?.install || status === "preparing") return;
    if (status !== "idle") return;
    setError(null);
    if (!installedRef.current) {
      setStatus("preparing");
      // 日本語の認識データ（ブラウザが持つ。ほかのサイトとも共用）を、押したときだけ取得する。
      const installed = await Recognition.install(OPTIONS).catch(() => false);
      if (!installed) {
        setStatus("idle");
        setError("failed");
        return;
      }
      installedRef.current = true;
    }
    start(Recognition);
  }, [start, status]);

  return { status, error, toggle };
}
