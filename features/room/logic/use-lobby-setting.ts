"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";

const REPLY_TIMEOUT_MS = 5000;

type Options<T> = {
  // RoomDO から届いた値（useRoomState が持つ）。
  value: T;
  connected: boolean;
  blocked: boolean;
  send: (message: ClientMessage) => boolean;
  // 送るメッセージ。値は丸ごと送るので、最後に送ったものだけを重ねる。
  toMessage: (value: T, operationId: string) => ClientMessage;
  // snapshot にこの設定が載っていれば、サーバーが扱える。
  isSupported: (
    snapshot: Extract<ServerMessage, { type: "snapshot" }>,
  ) => boolean;
  // 自分の変更の通知なら、その operationId。
  changedOperationId: (message: ServerMessage) => string | null;
  failedMessage: string;
  // 失敗を、欄やボタンのそばの表示へ渡す。
  onFailure: (message: string) => void;
  // 待ちを過ぎて失敗と伝えた変更が、後から通ったと届いたとき。伝えた失敗を取り下げる。
  onRecovered?: (message: string) => void;
};

export type LobbySettingControls<T> = {
  // サーバーの値に、まだ返事の来ていない自分の変更を重ねたもの。
  value: T;
  disabled: boolean;
  change: (value: T) => void;
  applyMessage: (message: ServerMessage) => boolean;
};

// 開始待ちで、中の参加者なら誰でも変えられる設定（ADR 0025）。選んだ値はすぐ表示し、
// 断られたり返事が来なかったりしたら元に戻して知らせる。
export function useLobbySetting<T>({
  value,
  connected,
  blocked,
  send,
  toMessage,
  isSupported,
  changedOperationId,
  failedMessage,
  onFailure,
  onRecovered,
}: Options<T>): LobbySettingControls<T> {
  const onFailureRef = useRef(onFailure);
  onFailureRef.current = onFailure;
  const onRecoveredRef = useRef(onRecovered);
  onRecoveredRef.current = onRecovered;
  // 返事を待ち切れずに失敗と伝えた変更。後から通ったと届いたら取り下げる。
  const lateOperations = useRef(new Set<string>());
  const [supported, setSupported] = useState(false);
  const [pending, setPending] = useState<{
    operationId: string;
    value: T;
  } | null>(null);
  // 送った変更ごとに返事を待つ時計を持つ。後の変更で前の変更の待ち時間を延ばさない。
  const timeouts = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const disabled = !connected || blocked || !supported;
  const settle = useCallback(
    (operationId: string, failed: boolean) => {
      const timeout = timeouts.current.get(operationId);
      if (timeout === undefined) return;
      clearTimeout(timeout);
      timeouts.current.delete(operationId);
      setPending((current) =>
        current?.operationId === operationId ? null : current,
      );
      if (failed) onFailureRef.current(failedMessage);
    },
    [failedMessage],
  );
  useEffect(() => {
    const active = timeouts.current;
    return () => {
      for (const timeout of active.values()) clearTimeout(timeout);
    };
  }, []);
  useEffect(() => {
    if (connected) return;
    // 切れた後の通知は届かないので、取り下げの控えも捨てる（つなぎ直した状態で値を見せる）。
    lateOperations.current.clear();
    if (timeouts.current.size === 0) return;
    // 切れたら待っている変更をまとめて戻し、知らせは1回にする。
    for (const timeout of timeouts.current.values()) clearTimeout(timeout);
    timeouts.current.clear();
    setPending(null);
    onFailureRef.current(failedMessage);
  }, [connected, failedMessage]);
  return {
    value: pending ? pending.value : value,
    disabled,
    change(next) {
      if (disabled) return;
      const operationId = crypto.randomUUID();
      if (!send(toMessage(next, operationId))) {
        onFailureRef.current(failedMessage);
        return;
      }
      timeouts.current.set(
        operationId,
        setTimeout(() => {
          lateOperations.current.add(operationId);
          settle(operationId, true);
        }, REPLY_TIMEOUT_MS),
      );
      setPending({ operationId, value: next });
    },
    applyMessage(message) {
      if (message.type === "snapshot") setSupported(isSupported(message));
      // 変更の通知は全員の状態として useRoomState にも渡す。
      const changed = changedOperationId(message);
      if (changed) settle(changed, false);
      if (changed && lateOperations.current.delete(changed))
        onRecoveredRef.current?.(failedMessage);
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
