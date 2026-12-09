"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import type { StepMinutesKey, StepMinutesMap } from "@/contracts/step-minutes";

export type StepMinutesControls = {
  // サーバーの時間に、まだ返事の来ていない自分の変更を重ねたもの。
  stepMinutes: StepMinutesMap;
  disabled: boolean;
  change: (step: StepMinutesKey, minutes: number) => void;
};

type Options = {
  // RoomDO から届いた時間（useRoomState が持つ）。
  stepMinutes: StepMinutesMap;
  connected: boolean;
  blocked: boolean;
  send: (message: ClientMessage) => boolean;
  // 失敗を、欄やボタンのそばの表示へ渡す。
  onFailure: (message: string) => void;
  // 待ちを過ぎて失敗と伝えた変更が、後から通ったと届いたとき。伝えた失敗を取り下げる。
  onRecovered?: (message: string) => void;
};

type Pending = { operationId: string; step: StepMinutesKey; minutes: number };

// 待機室でステップの時間を変える。中の参加者なら誰でも変えられ、結果は全員へ届く（ADR 0025）。
// 打った時間はすぐ表示し、断られたり返事が来なかったりしたら元に戻して知らせる。
export function useStepMinutes({
  stepMinutes,
  connected,
  blocked,
  send,
  onFailure,
  onRecovered,
}: Options): StepMinutesControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const t = useTranslations("app.lobbyFlow");
  const onFailureRef = useRef(onFailure);
  onFailureRef.current = onFailure;
  const onRecoveredRef = useRef(onRecovered);
  onRecoveredRef.current = onRecovered;
  // 返事を待ち切れずに失敗と伝えた変更。後から通ったと届いたら取り下げる。
  const lateOperations = useRef(new Set<string>());
  const [supported, setSupported] = useState(false);
  const [pending, setPending] = useState<readonly Pending[]>([]);
  const timeouts = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const disabled = !connected || blocked || !supported;
  const settle = useCallback(
    (operationId: string, failed: boolean) => {
      const timeout = timeouts.current.get(operationId);
      if (!timeout) return;
      clearTimeout(timeout);
      timeouts.current.delete(operationId);
      setPending((current) =>
        current.filter((item) => item.operationId !== operationId),
      );
      if (failed) onFailureRef.current(t("minutesFailed"));
    },
    [t],
  );
  useEffect(() => {
    const active = timeouts.current;
    return () => {
      for (const timeout of active.values()) clearTimeout(timeout);
      active.clear();
    };
  }, []);
  useEffect(() => {
    if (connected) return;
    // 切れた後の通知は届かないので、取り下げの控えも捨てる（つなぎ直した状態で値を見せる）。
    lateOperations.current.clear();
    for (const operationId of [...timeouts.current.keys()])
      settle(operationId, true);
  }, [connected, settle]);
  const shown = useMemo(() => {
    if (pending.length === 0) return stepMinutes;
    const next: StepMinutesMap = { ...stepMinutes };
    for (const item of pending) next[item.step] = item.minutes;
    return next;
  }, [stepMinutes, pending]);
  return {
    stepMinutes: shown,
    disabled,
    change(step, minutes) {
      if (disabled || shown[step] === minutes) return;
      const operationId = crypto.randomUUID();
      if (!send({ type: "room:step-minutes", step, minutes, operationId })) {
        onFailureRef.current(t("minutesFailed"));
        return;
      }
      timeouts.current.set(
        operationId,
        setTimeout(() => {
          lateOperations.current.add(operationId);
          settle(operationId, true);
        }, 5000),
      );
      setPending((current) => [...current, { operationId, step, minutes }]);
    },
    applyMessage(message) {
      if (message.type === "snapshot")
        setSupported(message.stepMinutes !== undefined);
      // 変更の通知は全員の状態として useRoomState にも渡す。
      if (message.type === "room:step-minutes-changed") {
        settle(message.operationId, false);
        if (lateOperations.current.delete(message.operationId))
          onRecoveredRef.current?.(t("minutesFailed"));
      }
      // 待ちを過ぎた後に断られたなら、伝えた失敗のとおりなので取り下げの控えを外す。
      if (message.type === "error" && message.operationId)
        lateOperations.current.delete(message.operationId);
      if (
        message.type === "error" &&
        message.operationId &&
        timeouts.current.has(message.operationId)
      ) {
        settle(message.operationId, true);
        return true;
      }
      return false;
    },
  };
}
