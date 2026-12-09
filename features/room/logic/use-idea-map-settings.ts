"use client";

import { useTranslations } from "next-intl";
import type { IdeaMapSettings } from "@/contracts/idea-map-settings";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useLobbySetting } from "./use-lobby-setting";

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
  // 失敗を、欄やボタンのそばの表示へ渡す。
  onFailure: (message: string) => void;
  // 待ちを過ぎて失敗と伝えた変更が、後から通ったと届いたとき。伝えた失敗を取り下げる。
  onRecovered?: (message: string) => void;
};

// 開始待ちで2軸マップの軸の名前と背景の型を変える。中の参加者なら誰でも変えられ、
// 結果は全員へ届く（ADR 0025）。選んだ設定はすぐ表示し、断られたり返事が来なかったり
// したら元に戻して知らせる。設定は丸ごと送るので、最後に送ったものだけを重ねる。
export function useIdeaMapSettings({
  ideaMapSettings,
  connected,
  blocked,
  send,
  onFailure,
  onRecovered,
}: Options): IdeaMapSettingsControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const t = useTranslations("app.lobbyFlow");
  const { value, ...controls } = useLobbySetting({
    value: ideaMapSettings,
    connected,
    blocked,
    send,
    onFailure,
    onRecovered,
    toMessage: (settings, operationId) => ({
      type: "room:idea-map-settings",
      settings,
      operationId,
    }),
    isSupported: (snapshot) => snapshot.ideaMapSettings !== undefined,
    changedOperationId: (message) =>
      message.type === "room:idea-map-settings-changed"
        ? message.operationId
        : null,
    failedMessage: t("ideaMapFailed"),
  });
  return { ideaMapSettings: value, ...controls };
}
