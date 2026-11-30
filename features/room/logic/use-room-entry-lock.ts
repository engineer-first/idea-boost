"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";

export type RoomEntryLockControls = {
  locked: boolean;
  // サーバーが締め切りを扱えるか（snapshot に entryLocked が来たか）。
  supported: boolean;
  pending: boolean;
  error: string | null;
  disabled: boolean;
  setLocked: (locked: boolean) => void;
};

type Options = {
  connected: boolean;
  blocked: boolean;
  send: (message: ClientMessage) => boolean;
};

// 入室の締め切り。中の参加者なら誰でも切り替えられ、結果は全員へ届く（ADR 0025）。
export function useRoomEntryLock({
  connected,
  blocked,
  send,
}: Options): RoomEntryLockControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const locale = useLocale();
  const t = useTranslations("app.boardEntryLock");
  const [locked, setLockedState] = useState(false);
  const [supported, setSupported] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const operation = useRef<string | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disabled = !connected || blocked || !supported;
  const finish = useCallback((message: string | null = null) => {
    operation.current = null;
    if (timeout.current) clearTimeout(timeout.current);
    timeout.current = null;
    setPending(false);
    setError(message);
  }, []);
  useEffect(
    () => () => {
      if (timeout.current) clearTimeout(timeout.current);
    },
    [],
  );
  useEffect(() => {
    if (!connected && operation.current) finish(t("connectionLost"));
  }, [connected, finish, t]);
  return {
    locked,
    supported,
    pending,
    error,
    disabled,
    setLocked(next) {
      if (disabled || operation.current) return;
      const id = crypto.randomUUID();
      operation.current = id;
      setPending(true);
      setError(null);
      if (!send({ type: "room:entry-lock", locked: next, operationId: id })) {
        finish(t("sendFailed"));
        return;
      }
      if (operation.current === id)
        timeout.current = setTimeout(() => finish(t("resultUnknown")), 5000);
    },
    applyMessage(message) {
      if (message.type === "snapshot") {
        setLockedState(message.entryLocked ?? false);
        setSupported(message.entryLocked !== undefined);
      }
      if (message.type === "room:entry-lock-changed") {
        setLockedState(message.locked);
        if (message.operationId === operation.current) finish();
        return true;
      }
      if (
        message.type === "error" &&
        operation.current &&
        message.operationId === operation.current
      ) {
        finish(locale === "en" ? t("genericError") : message.message);
        return true;
      }
      return false;
    },
  };
}
