"use client";

import { useTranslations } from "next-intl";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import type { StartPhase } from "@/contracts/start-phase";
import { useLobbySetting } from "./use-lobby-setting";

export type StartPhaseControls = {
  // サーバーの値に、まだ返事の来ていない自分の変更を重ねたもの。
  startPhase: StartPhase;
  disabled: boolean;
  change: (startPhase: StartPhase) => void;
};

type Options = {
  // RoomDO から届いた値（useRoomState が持つ）。
  startPhase: StartPhase;
  connected: boolean;
  blocked: boolean;
  send: (message: ClientMessage) => boolean;
  // 失敗を、欄やボタンのそばの表示へ渡す。
  onFailure: (message: string) => void;
  // 待ちを過ぎて失敗と伝えた変更が、後から通ったと届いたとき。伝えた失敗を取り下げる。
  onRecovered?: (message: string) => void;
};

// 開始待ちで始めるフェーズ（課題から／アイデアから）を選ぶ。中の参加者なら誰でも変えられ、
// 結果は全員へ届く（ADR 0025）。進め方（useBoardMode）と同じ道筋で送る。
export function useStartPhase({
  startPhase,
  connected,
  blocked,
  send,
  onFailure,
  onRecovered,
}: Options): StartPhaseControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const t = useTranslations("app.lobbyFlow");
  const { value, ...controls } = useLobbySetting({
    value: startPhase,
    connected,
    blocked,
    send,
    onFailure,
    onRecovered,
    toMessage: (next, operationId) => ({
      type: "room:start-phase",
      startPhase: next,
      operationId,
    }),
    isSupported: (snapshot) => snapshot.startPhase !== undefined,
    changedOperationId: (message) =>
      message.type === "room:start-phase-changed" ? message.operationId : null,
    failedMessage: t("boardModeFailed"),
  });
  return { startPhase: value, ...controls };
}
