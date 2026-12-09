"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  getRecognitionConstructor,
  type LocalSpeechRecognition,
  type LocalSpeechRecognitionConstructor,
  recognitionOptions,
} from "./local-speech-recognition";

// 声で付箋の本文を書く。ブラウザの音声認識（Web Speech API）を端末内だけで動かす（processLocally）。
// 端末内で画面の言語を認識できないブラウザ（Safari・Firefox・スマホなど）では使えない扱いにし、
// 音声をクラウドの認識へ送る既定の動きには頼らない。音声は保存しない。
// 押したときだけマイクを使い、もう一度押すか上限の時間で止める。

const DEFAULT_LANG = "ja-JP";
/** 押し忘れてマイクが開いたままにならないよう、押して聞き始めてから（マイクの許可を待つ間も含めて）この時間で止める。 */
export const VOICE_INPUT_MAX_MS = 60_000;

export type VoiceInputStatus =
  | "unsupported"
  | "checking"
  | "idle"
  | "preparing"
  | "listening";
export type VoiceInputError = "denied" | "failed";

/** 失敗を数える。理由は種類だけ（ブラウザが返す error の値は決まった英字の種類名）で、声も文字も送らない。 */
function captureVoiceInputFailed(
  reason: "denied" | "recognition" | "install" | "start",
  code?: string,
) {
  void captureAnalyticsEvent(
    "voice_input_failed",
    code === undefined ? { reason } : { reason, code },
  );
}

export function useVoiceInput({
  enabled,
  lang = DEFAULT_LANG,
  onText,
}: {
  enabled: boolean;
  /** 聞く言語（BCP 47）。画面の言語に合わせる。 */
  lang?: string;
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
  // 認識データを取得している間か。もう一度押されたら取り消す。
  const installingRef = useRef<{ cancelled: boolean; lang: string } | null>(
    null,
  );
  const langRef = useRef(lang);
  langRef.current = lang;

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
    // 言語が変わったら、前の言語の取得済みを引き継がず、取得中なら取り消す。
    installedRef.current = false;
    if (installingRef.current) {
      installingRef.current.cancelled = true;
      installingRef.current = null;
    }
    // 対応の問い合わせだけで、認識データは取得しない（押したときに install する）。
    Recognition.available(recognitionOptions(lang)).then(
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
  }, [enabled, lang]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  // 認識データの取得を待つ間に画面から外れたら、取得が終わっても聞き始めない。
  const unmountedRef = useRef(false);
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      clearTimer();
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    };
  }, [clearTimer]);

  const start = useCallback(
    (Recognition: LocalSpeechRecognitionConstructor) => {
      const recognition = new Recognition();
      recognition.lang = lang;
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.processLocally = true;
      recognition.onstart = () => {
        if (recognitionRef.current !== recognition) return;
        setStatus("listening");
        void captureAnalyticsEvent("voice_input_started", {});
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
        const denied =
          event.error === "not-allowed" || event.error === "audio-capture";
        setError(denied ? "denied" : "failed");
        captureVoiceInputFailed(denied ? "denied" : "recognition", event.error);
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
      try {
        recognition.start();
        // 押してから上限の時間で止める（開始の知らせが遅れても・来なくても）。
        clearTimer();
        timerRef.current = setTimeout(() => {
          recognition.stop();
        }, VOICE_INPUT_MAX_MS);
      } catch {
        // 端末内で始められない（言語や processLocally を受け付けない）ときは、準備中のままにしない。
        recognitionRef.current = null;
        setStatus("idle");
        setError("failed");
        captureVoiceInputFailed("start");
      }
    },
    [clearTimer, lang],
  );

  const toggle = useCallback(async () => {
    const current = recognitionRef.current;
    if (current) {
      current.stop();
      void captureAnalyticsEvent("voice_input_pressed", { action: "stop" });
      return;
    }
    const installing = installingRef.current;
    if (installing) {
      // 取得を待つ間にもう一度押したら取り消す。取得は続いても、終わった後に聞き始めない。
      installing.cancelled = true;
      installingRef.current = null;
      setStatus("idle");
      void captureAnalyticsEvent("voice_input_pressed", { action: "cancel" });
      return;
    }
    const Recognition = getRecognitionConstructor();
    if (!Recognition?.install || status !== "idle") return;
    setError(null);
    // マイクのボタンを押して聞き始めようとした回数。許可や認識データの取得を待つ前に数える。
    void captureAnalyticsEvent("voice_input_pressed", { action: "start" });
    if (!installedRef.current) {
      const current = { cancelled: false, lang };
      installingRef.current = current;
      setStatus("preparing");
      // 言語の認識データ（ブラウザが持つ。ほかのサイトとも共用）を、押したときだけ取得する。
      const installed = await Recognition.install(
        recognitionOptions(lang),
      ).catch(() => false);
      // 取り消した後でも、同じ言語の取得が済んでいれば次に押したときに取得し直さない。
      if (installed && current.lang === langRef.current)
        installedRef.current = true;
      if (unmountedRef.current || current.cancelled) return;
      installingRef.current = null;
      if (!installed) {
        setStatus("idle");
        setError("failed");
        captureVoiceInputFailed("install");
        return;
      }
      installedRef.current = true;
    }
    start(Recognition);
  }, [lang, start, status]);

  return { status, error, toggle };
}
