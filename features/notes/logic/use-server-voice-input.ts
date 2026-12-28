"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  VOICE_LANGUAGES,
  type VoiceTranscript,
  VoiceTranscriptSchema,
} from "@/contracts/voice-input";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import {
  type ActiveVoiceInputStatus,
  captureVoiceInputFailed,
  captureVoiceInputFinished,
  VOICE_INPUT_MAX_MS,
  VOICE_INPUT_SILENCE_MS,
  type VoiceInputError,
} from "./use-voice-input";
import { createVoiceSegmenter, toPcm16 } from "./voice-audio";
import { openMicrophone } from "./voice-microphone";
import { hasVoiceWords } from "./voice-text";

// 端末の中で文字にできないブラウザ（Safari・Firefox・スマホ・認識データがまだ無い Chrome）で、声で付箋の本文を書く。
// 話の切れ目ごとに声をサーバーへ送り、話しながら文字を入れる。
// 声のある所だけを送り、ブラウザにもサーバーにも残さない。

/** 1 回の返事を待つ上限。回線が黙って切れても、待ち続けない（計測では最大 7 秒）。 */
const REQUEST_TIMEOUT_MS = 15_000;
/** 声を送る間は待つ上限を延ばす。上り 256kbps（1 ミリ秒に 32 バイト）の回線まで待てる。 */
const UPLOAD_BYTES_PER_MS = 32;
/** 送れなかったときに、待ってからやり直す間隔。 */
const RETRY_DELAYS_MS = [500, 2_000];

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function requestTranscript(
  url: string,
  body: Uint8Array<ArrayBuffer>,
): Promise<VoiceTranscript> {
  for (const delay of [...RETRY_DELAYS_MS, null]) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body,
        signal: AbortSignal.timeout(
          REQUEST_TIMEOUT_MS + body.byteLength / UPLOAD_BYTES_PER_MS,
        ),
      });
      const parsed = VoiceTranscriptSchema.safeParse(
        response.ok ? await response.json() : null,
      );
      if (parsed.success && (parsed.data.ok || parsed.data.reason === "limit"))
        return parsed.data;
      // 権限や形の誤りは、やり直しても変わらない。
      if (response.status >= 400 && response.status < 500) break;
    } catch {
      // 回線が切れた・返事が来ない。少し待ってやり直す。
    }
    if (delay !== null) await wait(delay);
  }
  return { ok: false, reason: "busy" };
}

export function useServerVoiceInput({
  endpoint,
  lang,
  onText,
  onInterim,
  onLevel,
  onLimit,
}: {
  /** null なら使わない。 */
  endpoint: string | null;
  /** 聞く言語（BCP 47）。画面の言語に合わせる。 */
  lang: string;
  /** 話した順に、確定した文だけを渡す。 */
  onText: (text: string) => void;
  /** 送った声の返事を待つ間だけ「…」を渡す。文字が来たら空にする。 */
  onInterim?: (text: string) => void;
  /** 声の大きさ（0〜1）。聞こえていることを見せるため。 */
  onLevel: (level: number) => void;
  /** 今日の無料枠を使い切った。 */
  onLimit: () => void;
}): {
  status: ActiveVoiceInputStatus;
  error: VoiceInputError | null;
  toggle: () => Promise<void>;
} {
  const [status, setStatus] = useState<ActiveVoiceInputStatus>("idle");
  const [waiting, setWaiting] = useState(0);
  const [error, setError] = useState<VoiceInputError | null>(null);
  const callbacks = useRef({ onText, onInterim, onLevel, onLimit });
  callbacks.current = { onText, onInterim, onLevel, onLimit };
  // 今の録音を止める。録音していなければ null。
  const stopRef = useRef<((keep: boolean) => void) | null>(null);
  // 返事が前後しても、話した順に入れる。
  const deliveredRef = useRef<Promise<void>>(Promise.resolve());
  const unmountedRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopRef.current?.(false);
    };
  }, []);

  const isWaiting = waiting > 0;
  useEffect(() => {
    if (!isWaiting) return;
    callbacks.current.onInterim?.("…");
    return () => callbacks.current.onInterim?.("");
  }, [isWaiting]);

  const send = useCallback(
    (
      samples: Float32Array,
      stop: (keep: boolean) => void,
      onWords: () => void,
    ) => {
      if (!endpoint) return;
      const language =
        VOICE_LANGUAGES.find((value) => lang.startsWith(value)) ?? "ja";
      const request = requestTranscript(
        `${endpoint}?lang=${language}`,
        toPcm16(samples),
      );
      setWaiting((count) => count + 1);
      deliveredRef.current = deliveredRef.current.then(async () => {
        const transcript = await request;
        if (unmountedRef.current) return;
        setWaiting((count) => count - 1);
        if (transcript.ok) {
          if (transcript.text) {
            if (hasVoiceWords(transcript.text, lang)) onWords();
            callbacks.current.onText(transcript.text);
          }
          return;
        }
        const limited = transcript.reason === "limit";
        setError(limited ? "limit" : "failed");
        captureVoiceInputFailed(limited ? "limit" : "recognition");
        // この声を録っていた録音だけを止める。上限でなければ、話の途中までは送る。
        stop(!limited);
        if (limited) callbacks.current.onLimit();
      });
    },
    [endpoint, lang],
  );

  const toggle = useCallback(async () => {
    if (stopRef.current) {
      void captureAnalyticsEvent("voice_input_pressed", {
        action: status === "listening" ? "stop" : "cancel",
      });
      stopRef.current(true);
      return;
    }
    if (!endpoint) return;
    setError(null);
    setStatus("preparing");
    void captureAnalyticsEvent("voice_input_pressed", { action: "start" });

    const segmenter = createVoiceSegmenter();
    const closing = new AbortController();
    let stopped = false;
    let listening = false;
    let hasText = false;
    const onWords = () => {
      hasText = true;
    };
    // 送った声の返事がすべて済んでから、この録音の結果を 1 回だけ数える。
    const reportWhenSettled = () => {
      if (!listening) return;
      deliveredRef.current = deliveredRef.current.then(() =>
        captureVoiceInputFinished("server", hasText),
      );
    };
    const stop = (keep: boolean) => {
      if (stopped) return;
      stopped = true;
      stopRef.current = null;
      clearTimeout(timer);
      closing.abort();
      callbacks.current.onLevel(0);
      if (unmountedRef.current) {
        reportWhenSettled();
        return;
      }
      setStatus("idle");
      if (keep)
        for (const samples of segmenter.flush()) send(samples, stop, onWords);
      reportWhenSettled();
    };
    // マイクの許可を待つ間も含めて、押してから上限の時間で止める。
    const timer = setTimeout(() => stop(true), VOICE_INPUT_MAX_MS);
    stopRef.current = stop;
    try {
      await openMicrophone({
        onSamples: (samples) => {
          if (stopped) return;
          for (const segment of segmenter.push(samples))
            send(segment, stop, onWords);
          callbacks.current.onLevel(segmenter.level());
          if (segmenter.silentMs() >= VOICE_INPUT_SILENCE_MS) stop(true);
        },
        onLost: () => stop(true),
        signal: closing.signal,
      });
    } catch (cause) {
      // 待つ間に取り消していたら、断られても知らせない。
      if (stopped) return;
      stop(false);
      const name = cause instanceof DOMException ? cause.name : "";
      const denied = ["NotAllowedError", "NotFoundError", "NotReadableError"];
      const isDenied = denied.includes(name);
      setError(isDenied ? "denied" : "failed");
      captureVoiceInputFailed(
        isDenied ? "denied" : "start",
        name ? name.toLowerCase() : undefined,
      );
      return;
    }
    if (stopped) return;
    listening = true;
    setStatus("listening");
    void captureAnalyticsEvent("voice_input_started", { engine: "server" });
  }, [endpoint, send, status]);

  return {
    status: status === "idle" && isWaiting ? "finishing" : status,
    error,
    toggle,
  };
}
