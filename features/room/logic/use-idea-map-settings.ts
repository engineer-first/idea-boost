"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import type { IdeaMapSettings } from "@/contracts/idea-map-settings";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { notify } from "@/lib/notify";

export type IdeaMapSettingsControls = {
  // サーバーの設定に、まだ返事の来ていない自分の変更を重ねたもの。
  ideaMapSettings: IdeaMapSettings;
  disabled: boolean;
  change: (settings: IdeaMapSettings) => void;
};

type Options = {
  // RoomDO から届いた設定（useRoomState が持つ）。
  ideaMapSettings: IdeaMapSettings;
  connected: boolean;
  blocked: boolean;
  send: (message: ClientMessage) => boolean;
};

type Pending = { operationId: string; settings: IdeaMapSettings };

const REPLY_TIMEOUT_MS = 5000;

// 開始待ちで2軸マップの軸の名前と背景の型を変える。中の参加者なら誰でも変えられ、
// 結果は全員へ届く（ADR 0025）。選んだ設定はすぐ表示し、断られたり返事が来なかったり
// したら元に戻して知らせる。設定は丸ごと送るので、最後に送ったものだけを重ねる。
export function useIdeaMapSettings({
  ideaMapSettings,
  connected,
  blocked,
  send,
}: Options): IdeaMapSettingsControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const t = useTranslations("app.lobbyFlow");
  const [supported, setSupported] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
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
      if (failed) notify.error(t("ideaMapFailed"));
    },
    [t],
  );
  useEffect(() => {
    const active = timeouts.current;
    return () => {
      for (const timeout of active.values()) clearTimeout(timeout);
    };
  }, []);
  useEffect(() => {
    if (connected || timeouts.current.size === 0) return;
    // 切れたら待っている変更をまとめて戻し、知らせは1回にする。
    for (const timeout of timeouts.current.values()) clearTimeout(timeout);
    timeouts.current.clear();
    setPending(null);
    notify.error(t("ideaMapFailed"));
  }, [connected, t]);
  const shown = pending?.settings ?? ideaMapSettings;
  return {
    ideaMapSettings: shown,
    disabled,
    change(settings) {
      if (disabled) return;
      const operationId = crypto.randomUUID();
      if (!send({ type: "room:idea-map-settings", settings, operationId })) {
        notify.error(t("ideaMapFailed"));
        return;
      }
      timeouts.current.set(
        operationId,
        setTimeout(() => settle(operationId, true), REPLY_TIMEOUT_MS),
      );
      setPending({ operationId, settings });
    },
    applyMessage(message) {
      if (message.type === "snapshot")
        setSupported(message.ideaMapSettings !== undefined);
      // 変更の通知は全員の状態として useRoomState にも渡す。
      if (message.type === "room:idea-map-settings-changed")
        settle(message.operationId, false);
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
