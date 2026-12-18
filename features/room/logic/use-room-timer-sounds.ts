"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TimerState } from "@/contracts/room-protocol";

export const ROOM_TIMER_SOUND_STORAGE_KEY =
  "idea-boost.timer-sounds.enabled.v1";
export const ROOM_TIMER_SOUND_VOLUME_STORAGE_KEY =
  "idea-boost.timer-sounds.volume.v1";

const WARNING_SECONDS = [5, 4, 3, 2, 1] as const;
// ブラウザの自動再生制限を解く操作（HTML の activation-triggering events）。
const AUDIO_UNLOCK_EVENTS = [
  "pointerdown",
  "pointerup",
  "keydown",
  "touchend",
] as const;

// Escape、タッチの押し始め、マウスの離しは再生許可にならないため、
// その時点で AudioContext を作らない。
function isActivationTriggeringEvent(event: Event): boolean {
  if (event.type === "keydown") {
    return (event as KeyboardEvent).key !== "Escape";
  }
  if (event.type === "pointerdown") {
    return (event as PointerEvent).pointerType === "mouse";
  }
  if (event.type === "pointerup") {
    return (event as PointerEvent).pointerType !== "mouse";
  }
  return true;
}
const WARNING_LATE_TOLERANCE_MS = 250;
const END_LATE_TOLERANCE_MS = 2_000;
// 音量 1（いちばん大きい）のときの山の大きさ。既定の音量 0.5 で今までの大きさ（0.04）になる。
const TIMER_SOUND_MAX_PEAK_GAIN = 0.08;
export const DEFAULT_TIMER_SOUND_VOLUME = 0.5;
// 音量を動かしている間に試しの音を重ねすぎない間隔。
const VOLUME_PREVIEW_INTERVAL_MS = 200;
const TIMER_SOUND_GAP_SECONDS = 0.05;

type TimerSoundTone = {
  frequencyHz: number;
  durationMs: number;
  oscillatorType?: OscillatorType;
};

type TimerSoundPattern = readonly TimerSoundTone[];
type WarningSecond = (typeof WARNING_SECONDS)[number];

const TIMER_SOUND_PATTERNS: Record<
  "start" | "end" | "votingComplete",
  TimerSoundPattern
> = {
  start: [
    { frequencyHz: 523.25, durationMs: 105 },
    { frequencyHz: 659.25, durationMs: 115 },
    { frequencyHz: 783.99, durationMs: 155 },
  ],
  end: [
    { frequencyHz: 523.25, durationMs: 90, oscillatorType: "triangle" },
    { frequencyHz: 659.25, durationMs: 100, oscillatorType: "triangle" },
    { frequencyHz: 783.99, durationMs: 120, oscillatorType: "triangle" },
    { frequencyHz: 1046.5, durationMs: 220, oscillatorType: "triangle" },
  ],
  votingComplete: [
    {
      frequencyHz: 783.99,
      durationMs: 90,
      oscillatorType: "triangle",
    },
    {
      frequencyHz: 1174.66,
      durationMs: 180,
      oscillatorType: "triangle",
    },
  ],
};

const WARNING_SOUND_PATTERNS: Record<WarningSecond, TimerSoundPattern> = {
  5: [{ frequencyHz: 523.25, durationMs: 85, oscillatorType: "triangle" }],
  4: [{ frequencyHz: 587.33, durationMs: 85, oscillatorType: "triangle" }],
  3: [{ frequencyHz: 659.25, durationMs: 85, oscillatorType: "triangle" }],
  2: [{ frequencyHz: 783.99, durationMs: 85, oscillatorType: "triangle" }],
  1: [{ frequencyHz: 880, durationMs: 85, oscillatorType: "triangle" }],
};

export type TimerSoundControls = {
  enabled: boolean;
  playbackBlocked: boolean;
  onEnable: () => Promise<void>;
  onMute: () => void;
  // 0〜1。この端末に保存する。
  volume: number;
  onVolumeChange: (volume: number) => void;
};

type UseRoomTimerSoundsOptions = {
  timer: TimerState;
  serverOffsetMs: number;
  timerUpdateVersion: number;
  votingCompletion?: {
    roundKey: string | null;
    isComplete: boolean;
    isDisconnected: boolean;
  };
  now?: () => number;
};

type PreviousTimerEvent = {
  timer: TimerState;
  timerUpdateVersion: number;
};

function getTimerRunKey(timerUpdateVersion: number, endsAt: number): string {
  return `${timerUpdateVersion}:${endsAt}`;
}

// 既定はオン。利用者が明示的に消音したときだけ "false" を保存してオフにする。
function readSoundPreference(): boolean {
  try {
    return (
      window.localStorage.getItem(ROOM_TIMER_SOUND_STORAGE_KEY) !== "false"
    );
  } catch {
    return true;
  }
}

function readVolumePreference(): number {
  try {
    const saved = window.localStorage.getItem(
      ROOM_TIMER_SOUND_VOLUME_STORAGE_KEY,
    );
    const volume = saved === null ? Number.NaN : Number(saved);
    return Number.isFinite(volume) && volume >= 0 && volume <= 1
      ? volume
      : DEFAULT_TIMER_SOUND_VOLUME;
  } catch {
    return DEFAULT_TIMER_SOUND_VOLUME;
  }
}

function writeVolumePreference(volume: number): void {
  try {
    window.localStorage.setItem(
      ROOM_TIMER_SOUND_VOLUME_STORAGE_KEY,
      String(volume),
    );
  } catch {
    // 保存できない環境でも、この画面の間は選んだ音量で鳴らす。
  }
}

function writeSoundPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(
      ROOM_TIMER_SOUND_STORAGE_KEY,
      enabled ? "true" : "false",
    );
  } catch {
    // 音声設定はこのタブで利用できればよく、保存できない環境でも操作を続ける。
  }
}

function createTimerSound(
  context: AudioContext,
  pattern: TimerSoundPattern,
  volume: number,
  onCreated: (oscillator: OscillatorNode) => void,
  onEnded: (oscillator: OscillatorNode) => void,
): void {
  let startsAt = context.currentTime;
  for (const tone of pattern) {
    const endsAt = startsAt + tone.durationMs / 1_000;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();

    oscillator.type = tone.oscillatorType ?? "sine";
    oscillator.frequency.setValueAtTime(tone.frequencyHz, startsAt);
    envelope.gain.setValueAtTime(0, startsAt);
    const peakGain = TIMER_SOUND_MAX_PEAK_GAIN * volume;
    envelope.gain.linearRampToValueAtTime(peakGain, startsAt + 0.008);
    envelope.gain.setValueAtTime(peakGain, endsAt - 0.008);
    envelope.gain.linearRampToValueAtTime(0, endsAt);
    oscillator.connect(envelope);
    envelope.connect(context.destination);
    oscillator.onended = () => onEnded(oscillator);
    onCreated(oscillator);
    oscillator.start(startsAt);
    oscillator.stop(endsAt);

    startsAt = endsAt + TIMER_SOUND_GAP_SECONDS;
  }
}

// 入室前の画面で操作済みなら、ブラウザは AudioContext の開始を許可している。
function hasBrowserUserActivation(): boolean {
  return navigator.userActivation?.hasBeenActive === true;
}

function systemNow(): number {
  return Date.now();
}

export function useRoomTimerSounds({
  timer,
  serverOffsetMs,
  timerUpdateVersion,
  votingCompletion = {
    roundKey: null,
    isComplete: false,
    isDisconnected: false,
  },
  now = systemNow,
}: UseRoomTimerSoundsOptions): TimerSoundControls {
  const [enabled, setEnabled] = useState(false);
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const [volume, setVolume] = useState(DEFAULT_TIMER_SOUND_VOLUME);
  const volumeRef = useRef(DEFAULT_TIMER_SOUND_VOLUME);
  const lastPreviewAtRef = useRef(Number.NEGATIVE_INFINITY);
  const enabledRef = useRef(false);
  const playbackBlockedRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  // この画面で一度でも AudioContext を再生状態にできたか。できる前の失敗は
  // 自動再生制限によるものなので、警告を出さずに利用者の操作を待つ。
  const audioUnlockedRef = useRef(false);
  const playbackGenerationRef = useRef(0);
  const timerCueGenerationRef = useRef(0);
  const activeOscillatorsRef = useRef(new Set<OscillatorNode>());
  const firedCueKeysRef = useRef(new Set<string>());
  const notifiedVotingRoundsRef = useRef(
    new Set(
      votingCompletion.roundKey !== null && votingCompletion.isComplete
        ? [votingCompletion.roundKey]
        : [],
    ),
  );
  const armedEndRunKeyRef = useRef<string | null>(null);
  const previousTimerEventRef = useRef<PreviousTimerEvent>({
    timer,
    timerUpdateVersion,
  });
  const previousVotingCompletionRef = useRef(votingCompletion);

  const setEnabledState = useCallback((nextEnabled: boolean) => {
    enabledRef.current = nextEnabled;
    setEnabled(nextEnabled);
  }, []);

  const stopActiveSounds = useCallback(() => {
    playbackGenerationRef.current += 1;
    for (const oscillator of activeOscillatorsRef.current) {
      try {
        oscillator.stop();
      } catch {
        // すでに再生を終えた音は停止しなくてよい。
      }
    }
    activeOscillatorsRef.current.clear();
  }, []);

  const blockPlayback = useCallback(() => {
    if (playbackBlockedRef.current) return;
    playbackBlockedRef.current = true;
    setEnabledState(false);
    setPlaybackBlocked(true);
    stopActiveSounds();
  }, [setEnabledState, stopActiveSounds]);

  const getReadyAudioContext = useCallback(async (): Promise<AudioContext> => {
    let context = audioContextRef.current;
    if (!context || context.state === "closed") {
      if (typeof window.AudioContext !== "function") {
        throw new Error("Web Audio API is not available");
      }
      context = new window.AudioContext();
      audioContextRef.current = context;
    }
    if (context.state !== "running") await context.resume();
    if (context.state !== "running") {
      throw new Error("AudioContext did not start");
    }
    audioUnlockedRef.current = true;
    return context;
  }, []);

  const playSound = useCallback(
    (pattern: TimerSoundPattern, canPlay: () => boolean = () => true) => {
      if (!enabledRef.current) return;
      const wasUnlocked = audioUnlockedRef.current;
      // 利用者の操作より前に AudioContext を作ると自動再生制限で止められる。
      if (
        !wasUnlocked &&
        audioContextRef.current === null &&
        !hasBrowserUserActivation()
      ) {
        return;
      }
      const generation = playbackGenerationRef.current;
      const isCurrent = () =>
        generation === playbackGenerationRef.current && canPlay();
      void getReadyAudioContext()
        .then((context) => {
          if (!enabledRef.current || !isCurrent()) return;
          createTimerSound(
            context,
            pattern,
            volumeRef.current,
            (oscillator) => activeOscillatorsRef.current.add(oscillator),
            (oscillator) => activeOscillatorsRef.current.delete(oscillator),
          );
        })
        .catch(() => {
          if (isCurrent() && wasUnlocked) blockPlayback();
        });
    },
    [blockPlayback, getReadyAudioContext],
  );

  const playCueOnce = useCallback(
    (key: string, pattern: TimerSoundPattern, expiresAt?: number) => {
      if (!enabledRef.current || firedCueKeysRef.current.has(key)) return;
      firedCueKeysRef.current.add(key);
      const generation = timerCueGenerationRef.current;
      playSound(
        pattern,
        () =>
          generation === timerCueGenerationRef.current &&
          (expiresAt === undefined || now() <= expiresAt),
      );
    },
    [now, playSound],
  );

  useEffect(() => {
    if (readSoundPreference()) setEnabledState(true);
    const savedVolume = readVolumePreference();
    volumeRef.current = savedVolume;
    setVolume(savedVolume);
  }, [setEnabledState]);

  useEffect(() => {
    if (!enabled || audioUnlockedRef.current) return;
    let active = true;
    const removeListeners = () => {
      for (const type of AUDIO_UNLOCK_EVENTS) {
        window.removeEventListener(type, unlock, true);
      }
    };
    function unlock(event: Event) {
      if (!isActivationTriggeringEvent(event)) return;
      void getReadyAudioContext()
        .then(() => {
          if (active) removeListeners();
        })
        .catch(() => {
          // 許可されなければ次の操作で再試行する。
        });
    }
    for (const type of AUDIO_UNLOCK_EVENTS) {
      window.addEventListener(type, unlock, true);
    }
    return () => {
      active = false;
      removeListeners();
    };
  }, [enabled, getReadyAudioContext]);

  useEffect(() => {
    const previous = previousTimerEventRef.current;
    if (
      previous.timer.status !== timer.status ||
      (previous.timer.status === "running" &&
        timer.status === "running" &&
        previous.timer.endsAt !== timer.endsAt)
    ) {
      // 再描画や時刻補正では再生を切らず、意味が変わった未再生の通知だけ取り消す。
      timerCueGenerationRef.current += 1;
    }
    const receivedTimerUpdate =
      previous.timerUpdateVersion !== timerUpdateVersion;

    if (receivedTimerUpdate) {
      if (
        timer.status === "running" &&
        (previous.timer.status === "idle" || previous.timer.status === "ended")
      ) {
        playCueOnce(
          `start:${timerUpdateVersion}:${timer.endsAt}`,
          TIMER_SOUND_PATTERNS.start,
        );
      }

      if (timer.status === "ended" && previous.timer.status === "running") {
        const previousRunKey = getTimerRunKey(
          previous.timerUpdateVersion,
          previous.timer.endsAt,
        );
        const lateByMs = now() + serverOffsetMs - previous.timer.endsAt;
        if (
          armedEndRunKeyRef.current === previousRunKey &&
          lateByMs >= 0 &&
          lateByMs <= END_LATE_TOLERANCE_MS
        ) {
          playCueOnce(
            `end:${previousRunKey}`,
            TIMER_SOUND_PATTERNS.end,
            previous.timer.endsAt - serverOffsetMs + END_LATE_TOLERANCE_MS,
          );
        }
      }
    }

    previousTimerEventRef.current = { timer, timerUpdateVersion };
    if (timer.status !== "running") armedEndRunKeyRef.current = null;
  }, [playCueOnce, now, serverOffsetMs, timer, timerUpdateVersion]);

  useEffect(() => {
    const previous = previousVotingCompletionRef.current;
    const { roundKey, isComplete, isDisconnected } = votingCompletion;

    if (roundKey === null) {
      previousVotingCompletionRef.current = votingCompletion;
      return;
    }

    if (isDisconnected) {
      if (isComplete) notifiedVotingRoundsRef.current.add(roundKey);
      previousVotingCompletionRef.current = votingCompletion;
      return;
    }

    const enteredRound = previous.roundKey !== roundKey;
    const reconnected = previous.isDisconnected;
    if (enteredRound || reconnected) {
      if (isComplete) notifiedVotingRoundsRef.current.add(roundKey);
      previousVotingCompletionRef.current = votingCompletion;
      return;
    }

    if (
      !previous.isComplete &&
      isComplete &&
      !notifiedVotingRoundsRef.current.has(roundKey)
    ) {
      // 消音中でも通知済みにし、後から有効化されたときに過去音を鳴らさない。
      notifiedVotingRoundsRef.current.add(roundKey);
      playSound(TIMER_SOUND_PATTERNS.votingComplete);
    }

    previousVotingCompletionRef.current = votingCompletion;
  }, [playSound, votingCompletion]);

  useEffect(() => {
    if (!enabled || timer.status !== "running") {
      armedEndRunKeyRef.current = null;
      return;
    }

    const clientEndsAt = timer.endsAt - serverOffsetMs;
    const scheduledAt = now();
    const runKey = getTimerRunKey(timerUpdateVersion, timer.endsAt);
    if (clientEndsAt <= scheduledAt) {
      // 期限後の再描画でも既に予約した終了通知は受信まで保持する。
      // 期限切れsnapshotで初めて見たrunを後から予約することはない。
      if (armedEndRunKeyRef.current !== runKey) {
        armedEndRunKeyRef.current = null;
      }
      return;
    }

    armedEndRunKeyRef.current = runKey;
    const scheduledTimeouts = new Set<number>();

    const scheduleAt = (
      dueAt: number,
      onDue: (lateByMs: number) => void,
    ): void => {
      const timeoutId = window.setTimeout(
        () => {
          scheduledTimeouts.delete(timeoutId);
          if (!enabledRef.current) return;

          const lateByMs = now() - dueAt;
          if (lateByMs < 0) {
            scheduleAt(dueAt, onDue);
          } else {
            onDue(lateByMs);
          }
        },
        Math.max(0, Math.ceil(dueAt - now())),
      );
      scheduledTimeouts.add(timeoutId);
    };

    for (const seconds of WARNING_SECONDS) {
      const dueAt = clientEndsAt - seconds * 1_000;
      if (dueAt <= scheduledAt) continue;
      scheduleAt(dueAt, (lateByMs) => {
        if (lateByMs > WARNING_LATE_TOLERANCE_MS) return;
        playCueOnce(
          `warning:${runKey}:${seconds}`,
          WARNING_SOUND_PATTERNS[seconds],
          dueAt + WARNING_LATE_TOLERANCE_MS,
        );
      });
    }

    return () => {
      for (const timeoutId of scheduledTimeouts) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [enabled, now, playCueOnce, serverOffsetMs, timer, timerUpdateVersion]);

  useEffect(
    () => () => {
      stopActiveSounds();
      const context = audioContextRef.current;
      audioContextRef.current = null;
      if (context && context.state !== "closed") {
        void context.close().catch(() => undefined);
      }
    },
    [stopActiveSounds],
  );

  const onEnable = useCallback(async () => {
    const generation = ++playbackGenerationRef.current;
    playbackBlockedRef.current = false;
    setPlaybackBlocked(false);
    try {
      const context = await getReadyAudioContext();
      if (generation !== playbackGenerationRef.current) return;
      createTimerSound(
        context,
        TIMER_SOUND_PATTERNS.start,
        volumeRef.current,
        (oscillator) => activeOscillatorsRef.current.add(oscillator),
        (oscillator) => activeOscillatorsRef.current.delete(oscillator),
      );
      setEnabledState(true);
      writeSoundPreference(true);
    } catch {
      if (generation === playbackGenerationRef.current) blockPlayback();
    }
  }, [blockPlayback, getReadyAudioContext, setEnabledState]);

  const onMute = useCallback(() => {
    setEnabledState(false);
    playbackBlockedRef.current = false;
    setPlaybackBlocked(false);
    writeSoundPreference(false);
    stopActiveSounds();
  }, [setEnabledState, stopActiveSounds]);

  const onVolumeChange = useCallback(
    (nextVolume: number) => {
      const clamped = Math.min(1, Math.max(0, nextVolume));
      volumeRef.current = clamped;
      setVolume(clamped);
      writeVolumePreference(clamped);
      // 選んだ大きさを短く鳴らして聞かせる。動かし続けている間は間を空ける。
      const at = now();
      if (at - lastPreviewAtRef.current < VOLUME_PREVIEW_INTERVAL_MS) return;
      lastPreviewAtRef.current = at;
      playSound(WARNING_SOUND_PATTERNS[3]);
    },
    [now, playSound],
  );

  return {
    enabled,
    playbackBlocked,
    onEnable,
    onMute,
    volume,
    onVolumeChange,
  };
}
