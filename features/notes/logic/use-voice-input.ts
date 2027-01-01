"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  getRecognitionConstructor,
  type LocalSpeechRecognition,
  type LocalSpeechRecognitionConstructor,
  recognitionOptions,
} from "./local-speech-recognition";
import { hasVoiceWords } from "./voice-text";

// 声で付箋の本文を書く。ブラウザの音声認識（Web Speech API）を端末内だけで動かす（processLocally）。
// 端末内で画面の言語を認識できないブラウザ（Safari・Firefox・スマホなど）では使えない扱いにし、
// 音声をクラウドの認識へ送る既定の動きには頼らない。音声は保存しない。
// 押したときだけマイクを使い、もう一度押すか上限の時間で止める。

const DEFAULT_LANG = "ja-JP";
/** 押し忘れてマイクが開いたままにならないよう、押して聞き始めてから（マイクの許可を待つ間も含めて）この時間で止める。 */
export const VOICE_INPUT_MAX_MS = 60_000;
/** 声がしないまま、この長さが過ぎたら止める（マイクを開いたままにしない）。 */
export const VOICE_INPUT_SILENCE_MS = 10_000;

/** 止めてから、文字が確定するのを待つ長さ。 */
const VOICE_INPUT_STOP_WAIT_MS = 2_000;
/**
 * 認識データが端末にあるかを見分けるために待つ上限。Chrome は、データがあってもそのサイトで初めてなら
 * available() に downloadable と答える。install() は、データがあれば 1ms ほど、無ければ取得に数秒以上かかる。
 */
const INSTALLED_CHECK_MS = 200;

export type VoiceInputStatus =
  | "unsupported"
  | "checking"
  | "idle"
  | "preparing"
  | "listening"
  // マイクは止めた。話した分が文字になるのを待っている。
  | "finishing";
/** マイクを出せるときの状態。 */
export type ActiveVoiceInputStatus = Exclude<
  VoiceInputStatus,
  "unsupported" | "checking"
>;
export type VoiceInputError = "denied" | "failed" | "limit";

/** 失敗を数える。理由は種類だけ（ブラウザが返す error の値は決まった英字の種類名）で、声も文字も送らない。 */
export function captureVoiceInputFailed(
  reason: "denied" | "recognition" | "install" | "start" | "limit",
  code?: string,
) {
  void captureAnalyticsEvent(
    "voice_input_failed",
    code === undefined ? { reason } : { reason, code },
  );
}

/**
 * もう一度押したことを、聞き始めてから（stop）か、その前（cancel）かで数える。
 * voice_input_pressed に混ぜると、1 回使うたびに 2 回押したことになり、半分が聞けていないように見える。
 */
export function captureVoiceInputStopped(action: "stop" | "cancel") {
  void captureAnalyticsEvent("voice_input_stopped", { action });
}

/** 1 回の聞き取りが終わったことを、文が入力欄に入ったかどうかだけで数える。声も文も文字数も送らない。 */
export function captureVoiceInputFinished(
  engine: "device" | "server",
  hasText: boolean,
) {
  void captureAnalyticsEvent("voice_input_finished", {
    engine,
    result: hasText ? "text" : "empty",
  });
}

export function useVoiceInput({
  enabled,
  lang = DEFAULT_LANG,
  onText,
  onInterim,
}: {
  enabled: boolean;
  /** 聞く言語（BCP 47）。画面の言語に合わせる。 */
  lang?: string;
  /** 確定した文だけを渡す。途中の文は渡さない。 */
  onText: (text: string) => void;
  /** まだ確定していない文。確定したか、聞き終えたら空にする。 */
  onInterim?: (text: string) => void;
}): {
  /** 認識データが端末にあり、押したらすぐ聞けるか。 */
  ready: boolean;
  /**
   * 端末の中ですぐ聞けるなら true。認識データが無ければ、待たせずに false を返し、次のために取得を続ける。
   * 聞き始めはしない。取得が始まりうるので、押したときだけ呼ぶ。
   */
  prepare: () => Promise<boolean>;
  status: VoiceInputStatus;
  error: VoiceInputError | null;
  toggle: () => Promise<void>;
} {
  const [status, setStatus] = useState<VoiceInputStatus>(
    enabled ? "checking" : "unsupported",
  );
  const [error, setError] = useState<VoiceInputError | null>(null);
  const recognitionRef = useRef<LocalSpeechRecognition | null>(null);
  const finishRef = useRef<(() => void) | null>(null);
  // 今の聞き取りの結果を数える。聞き始めていなければ null。
  const reportRef = useRef<(() => void) | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;
  const onInterimRef = useRef(onInterim);
  onInterimRef.current = onInterim;
  // 端末に認識データがあるか。ref は待った後に読むため、state は画面に伝えるため。
  const installedRef = useRef(false);
  const [ready, setReady] = useState(false);
  const setInstalled = useCallback((installed: boolean) => {
    installedRef.current = installed;
    setReady(installed);
  }, []);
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
    setInstalled(false);
    if (installingRef.current) {
      installingRef.current.cancelled = true;
      installingRef.current = null;
    }
    // 対応の問い合わせだけで、認識データは取得しない（押したときに install する）。
    Recognition.available(recognitionOptions(lang)).then(
      (availability) => {
        if (cancelled) return;
        setInstalled(availability === "available");
        setStatus(availability === "unavailable" ? "unsupported" : "idle");
      },
      () => {
        if (!cancelled) setStatus("unsupported");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, lang, setInstalled]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (silenceTimerRef.current !== null) clearTimeout(silenceTimerRef.current);
    silenceTimerRef.current = null;
  }, []);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    setStatus("finishing");
    // 終わりの知らせが来ないブラウザでも、必ず止まるようにする。
    clearTimer();
    timerRef.current = setTimeout(
      () => finishRef.current?.(),
      VOICE_INPUT_STOP_WAIT_MS,
    );
  }, [clearTimer]);

  // 認識データの取得を待つ間に画面から外れたら、取得が終わっても聞き始めない。
  const unmountedRef = useRef(false);
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      clearTimer();
      if (!recognitionRef.current) return;
      recognitionRef.current.abort();
      recognitionRef.current = null;
      onInterimRef.current?.("");
      reportRef.current?.();
      reportRef.current = null;
    };
  }, [clearTimer]);

  const start = useCallback(
    (Recognition: LocalSpeechRecognitionConstructor) => {
      const recognition = new Recognition();
      recognition.lang = lang;
      recognition.continuous = true;
      // 短い文では、止めても確定の知らせが来ないことがある。途中の文を控え、終わったときに渡す。
      recognition.interimResults = true;
      let unconfirmed = "";
      let hasText = false;
      const deliver = (text: string) => {
        hasText ||= hasVoiceWords(text, lang);
        onTextRef.current(text);
      };
      reportRef.current = null;
      recognition.processLocally = true;
      const waitForVoice = () => {
        if (silenceTimerRef.current !== null)
          clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = setTimeout(stop, VOICE_INPUT_SILENCE_MS);
      };
      recognition.onstart = () => {
        if (recognitionRef.current !== recognition) return;
        waitForVoice();
        setStatus("listening");
        void captureAnalyticsEvent("voice_input_started", { engine: "device" });
        reportRef.current = () => captureVoiceInputFinished("device", hasText);
      };
      recognition.onresult = (event) => {
        if (recognitionRef.current !== recognition) return;
        // 止めた後に届く文では、待ち直さない（止めたら null になっている）。
        if (silenceTimerRef.current !== null) waitForVoice();
        unconfirmed = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result?.[0]?.transcript.trim() ?? "";
          if (!result?.isFinal) unconfirmed += text;
          else if (text) deliver(text);
        }
        onInterimRef.current?.(unconfirmed);
      };
      recognition.onerror = (event) => {
        if (recognitionRef.current !== recognition) return;
        if (event.error === "aborted" || event.error === "no-speech") return;
        const denied =
          event.error === "not-allowed" || event.error === "audio-capture";
        setError(denied ? "denied" : "failed");
        captureVoiceInputFailed(denied ? "denied" : "recognition", event.error);
      };
      const finish = () => {
        if (recognitionRef.current !== recognition) return;
        recognitionRef.current = null;
        clearTimer();
        setStatus("idle");
        onInterimRef.current?.("");
        if (unconfirmed) deliver(unconfirmed);
        reportRef.current?.();
        reportRef.current = null;
      };
      recognition.onend = finish;
      finishRef.current = () => {
        // もう聞き取りは要らない。途中の文を渡してから、認識も終わらせる。
        finish();
        recognition.abort();
      };
      recognitionRef.current = recognition;
      // マイクの許可を待つ間も、押したことが分かるようにする。
      setStatus("preparing");
      try {
        recognition.start();
        // 押してから上限の時間で止める（開始の知らせが遅れても・来なくても）。
        clearTimer();
        timerRef.current = setTimeout(stop, VOICE_INPUT_MAX_MS);
      } catch {
        // 端末内で始められない（言語や processLocally を受け付けない）ときは、準備中のままにしない。
        recognitionRef.current = null;
        setStatus("idle");
        setError("failed");
        captureVoiceInputFailed("start");
      }
    },
    [clearTimer, lang, stop],
  );

  const toggle = useCallback(async () => {
    if (recognitionRef.current) {
      stop();
      // 止めた後の待ち（finishing）に続けて押した分は、もう止めているので数えない。
      if (status !== "finishing")
        captureVoiceInputStopped(status === "preparing" ? "cancel" : "stop");
      return;
    }
    const installing = installingRef.current;
    if (installing) {
      // 取得を待つ間にもう一度押したら取り消す。取得は続いても、終わった後に聞き始めない。
      installing.cancelled = true;
      installingRef.current = null;
      setStatus("idle");
      captureVoiceInputStopped("cancel");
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
      if (installed && current.lang === langRef.current) setInstalled(true);
      if (unmountedRef.current || current.cancelled) return;
      installingRef.current = null;
      if (!installed) {
        setStatus("idle");
        setError("failed");
        captureVoiceInputFailed("install");
        return;
      }
    }
    start(Recognition);
  }, [lang, setInstalled, start, status, stop]);

  // prepare で取得している言語。取得が続く間は、押すたびに待たせず、取得も重ねない。
  const preparingLangRef = useRef<string | null>(null);
  const prepare = useCallback(async () => {
    if (installedRef.current) return true;
    const Recognition = getRecognitionConstructor();
    if (
      !Recognition?.install ||
      installingRef.current ||
      preparingLangRef.current === lang
    )
      return false;
    preparingLangRef.current = lang;
    const installed = Recognition.install(recognitionOptions(lang))
      // 取れなくても、ほかの方法で聞ける。次に押したときにまた試す。
      .catch(() => false)
      .then((ok) => {
        if (preparingLangRef.current === lang) preparingLangRef.current = null;
        if (!ok || unmountedRef.current || lang !== langRef.current)
          return false;
        setInstalled(true);
        return true;
      });
    return Promise.race([
      installed,
      new Promise<boolean>((resolve) => {
        setTimeout(() => resolve(false), INSTALLED_CHECK_MS);
      }),
    ]);
  }, [lang, setInstalled]);

  return { ready, prepare, status, error, toggle };
}
