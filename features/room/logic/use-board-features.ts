"use client";

import { useTranslations } from "next-intl";
import type { BoardFeatures } from "@/contracts/board-features";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useLobbySetting } from "./use-lobby-setting";

export type BoardFeatureControls = {
  // サーバーの値に、まだ返事の来ていない自分の変更を重ねたもの。
  features: BoardFeatures;
  disabled: boolean;
  change: (features: BoardFeatures) => void;
};

type Options = {
  // RoomDO から届いた値（useRoomState が持つ）。
  features: BoardFeatures;
  connected: boolean;
  blocked: boolean;
  send: (message: ClientMessage) => boolean;
  // 失敗を、欄やボタンのそばの表示へ渡す。
  onFailure: (message: string) => void;
};

// フリーボードで使う機能のオン・オフ。開始待ち（作るときの設定）でもフリーボードの最中（その場のスイッチ）でも、
// 中の参加者なら誰でも変えられ、結果は全員へ届く（ADR 0025）。
export function useBoardFeatures({
  features,
  connected,
  blocked,
  send,
  onFailure,
}: Options): BoardFeatureControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const t = useTranslations("app.freeBoard.features");
  const { value, ...controls } = useLobbySetting({
    value: features,
    connected,
    blocked,
    send,
    onFailure,
    toMessage: (next, operationId) => ({
      type: "room:board-features",
      features: next,
      operationId,
    }),
    isSupported: (snapshot) => snapshot.boardFeatures !== undefined,
    changedOperationId: (message) =>
      message.type === "room:board-features-changed"
        ? message.operationId
        : null,
    failedMessage: t("failed"),
  });
  return { features: value, ...controls };
}
