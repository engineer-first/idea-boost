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
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const operationIds = useRef(new Set<string>());
  const disabled = !connected || blocked || !supported;
  const settle = useCallback(
    (operationId: string, failed: boolean) => {
      if (!operationIds.current.delete(operationId)) return;
      setPending((current) =>
        current?.operationId === operationId ? null : current,
      );
      if (operationIds.current.size === 0 && timeout.current) {
        clearTimeout(timeout.current);
        timeout.current = null;
      }
      if (failed) notify.error(t("ideaMapFailed"));
    },
    [t],
  );
  const settleAll = useCallback(() => {
    for (const operationId of [...operationIds.current])
      settle(operationId, true);
  }, [settle]);
  useEffect(
    () => () => {
      if (timeout.current) clearTimeout(timeout.current);
    },
    [],
  );
  useEffect(() => {
    if (!connected) settleAll();
  }, [connected, settleAll]);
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
      operationIds.current.add(operationId);
      if (timeout.current) clearTimeout(timeout.current);
      timeout.current = setTimeout(settleAll, REPLY_TIMEOUT_MS);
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
        operationIds.current.has(message.operationId)
      ) {
        settle(message.operationId, true);
        return true;
      }
      return false;
    },
  };
}
