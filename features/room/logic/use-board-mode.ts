"use client";

import { useTranslations } from "next-intl";
import type { BoardMode } from "@/contracts/board-mode";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useLobbySetting } from "./use-lobby-setting";

export type BoardModeControls = {
  // サーバーの値に、まだ返事の来ていない自分の変更を重ねたもの。
  boardMode: BoardMode;
  disabled: boolean;
  change: (boardMode: BoardMode) => void;
};

type Options = {
  // RoomDO から届いた値（useRoomState が持つ）。
  boardMode: BoardMode;
  connected: boolean;
  blocked: boolean;
  send: (message: ClientMessage) => boolean;
  // 失敗を、欄やボタンのそばの表示へ渡す。
  onFailure: (message: string) => void;
  // 待ちを過ぎて失敗と伝えた変更が、後から通ったと届いたとき。伝えた失敗を取り下げる。
  onRecovered?: (message: string) => void;
};

// 開始待ちで進め方（流れに沿って／フリーボード）を選ぶ。中の参加者なら誰でも変えられ、
// 結果は全員へ届く（ADR 0025）。
export function useBoardMode({
  boardMode,
  connected,
  blocked,
  send,
  onFailure,
  onRecovered,
}: Options): BoardModeControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const t = useTranslations("app.lobbyFlow");
  const { value, ...controls } = useLobbySetting({
    value: boardMode,
    connected,
    blocked,
    send,
    onFailure,
    onRecovered,
    toMessage: (next, operationId) => ({
      type: "room:board-mode",
      boardMode: next,
      operationId,
    }),
    isSupported: (snapshot) => snapshot.boardMode !== undefined,
    changedOperationId: (message) =>
      message.type === "room:board-mode-changed" ? message.operationId : null,
    failedMessage: t("boardModeFailed"),
  });
  return { boardMode: value, ...controls };
}
