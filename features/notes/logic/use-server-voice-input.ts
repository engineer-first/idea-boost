"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  VOICE_LANGUAGES,
  VoiceReadySchema,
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
// 声のある所だけを送り、保存しない。送れなかった声だけは、もう一度押したときに送り直せるよう、
// この画面のメモリーに短い間だけ持つ。

/** 1 回の返事を待つ上限。回線が黙って切れても、待ち続けない（計測では最大 7 秒）。 */
const REQUEST_TIMEOUT_MS = 15_000;
/** 声を送る間は待つ上限を延ばす。上り 256kbps（1 ミリ秒に 32 バイト）の回線まで待てる。 */
const UPLOAD_BYTES_PER_MS = 32;
/** 送れなかったときに、待ってからやり直す間隔。 */
const RETRY_DELAYS_MS = [500, 2_000];
/** 今日の上限に達していないかの返事を待つ上限。過ぎたら、待たせずに聞き始める。 */
const READY_TIMEOUT_MS = 2_000;
/** 送れなかった声を持っておく長さ。過ぎるか、画面から外れたら捨てる。 */
export const VOICE_UNSENT_KEEP_MS = 5 * 60_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** 1 つの声。url に付けた番号は送り直しても変えず、同じ声が 1 人の上限に 2 度数えられないようにする。 */
type VoiceClip = { url: string; body: Uint8Array<ArrayBuffer> };

/** 今日の上限に達していて、話しても文字にできないか。分からないときは false。 */
async function isLimitReached(endpoint: string): Promise<boolean> {
  const check = async () => {
    const response = await fetch(endpoint);
    return !VoiceReadySchema.parse(await response.json()).ok;
  };
  return Promise.race([
    check().catch(() => false),
    wait(READY_TIMEOUT_MS).then(() => false),
  ]);
}

/** refused は、もう一度送っても変わらない（権限や形の誤り）。 */
async function requestTranscript({
  url,
  body,
}: VoiceClip): Promise<VoiceTranscript | { ok: false; reason: "refused" }> {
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
      if (response.status >= 400 && response.status < 500)
        return { ok: false, reason: "refused" };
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
  /** 送れなかった声を持っているか。次に押すと、その声から送り直す。 */
  hasUnsent: boolean;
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
  const unsentRef = useRef<VoiceClip[]>([]);
  const unsentTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [hasUnsent, setHasUnsent] = useState(false);
  const keepUnsent = useCallback((clips: VoiceClip[]) => {
    clearTimeout(unsentTimerRef.current);
    unsentRef.current = clips;
    setHasUnsent(clips.length > 0);
    if (clips.length > 0)
      unsentTimerRef.current = setTimeout(
        () => keepUnsent([]),
        VOICE_UNSENT_KEEP_MS,
      );
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopRef.current?.(false);
      clearTimeout(unsentTimerRef.current);
      unsentRef.current = [];
    };
  }, []);

  const isWaiting = waiting > 0;
  useEffect(() => {
    if (!isWaiting) return;
    callbacks.current.onInterim?.("…");
    return () => callbacks.current.onInterim?.("");
  }, [isWaiting]);

  const reachLimit = useCallback(() => {
    setError("limit");
    captureVoiceInputFailed("limit");
    // 今日はもう送れない。
    keepUnsent([]);
    callbacks.current.onLimit();
  }, [keepUnsent]);

  const sendClip = useCallback(
    (clip: VoiceClip, stop: (keep: boolean) => void, onWords: () => void) => {
      const request = requestTranscript(clip);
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
        // この声を録っていた録音だけを止める。上限でなければ、話の途中までは送る。
        if (transcript.reason === "limit") {
          stop(false);
          reachLimit();
          return;
        }
        if (transcript.reason === "busy")
          keepUnsent([...unsentRef.current, clip]);
        setError("failed");
        captureVoiceInputFailed("recognition");
        stop(true);
      });
    },
    [keepUnsent, lang, reachLimit],
  );
  const send = useCallback(
    (
      samples: Float32Array,
      stop: (keep: boolean) => void,
      onWords: () => void,
    ) => {
      const language =
        VOICE_LANGUAGES.find((value) => lang.startsWith(value)) ?? "ja";
      sendClip(
        {
          url: `${endpoint}?lang=${language}&clip=${crypto.randomUUID()}`,
          body: toPcm16(samples),
        },
        stop,
        onWords,
      );
    },
    [endpoint, lang, sendClip],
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
    // 前に送れなかった声を、新しく話す声より先に送り直す。
    const unsent = unsentRef.current;
    keepUnsent([]);
    for (const clip of unsent) sendClip(clip, stop, onWords);
    // 上限に達していたら、話し始める前に止める。マイクは待たずに開く（Safari は押した操作の中で開く必要がある）。
    const limitReached = isLimitReached(endpoint);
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
    const limited = await limitReached;
    if (stopped) return;
    if (limited) {
      stop(false);
      reachLimit();
      return;
    }
    listening = true;
    setStatus("listening");
    void captureAnalyticsEvent("voice_input_started", { engine: "server" });
  }, [endpoint, keepUnsent, reachLimit, send, sendClip, status]);

  return {
    status: status === "idle" && isWaiting ? "finishing" : status,
    error,
    hasUnsent,
    toggle,
  };
}
