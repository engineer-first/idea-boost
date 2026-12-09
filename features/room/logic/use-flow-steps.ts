"use client";

import { useTranslations } from "next-intl";
import type { FlowSteps } from "@/contracts/flow-steps";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import { useLobbySetting } from "./use-lobby-setting";

export type FlowStepsControls = {
  // サーバーの並びに、まだ返事の来ていない自分の変更を重ねたもの。旧サーバーでは null。
  flowSteps: FlowSteps | null;
  disabled: boolean;
  // 並び全体を置き換える（ADR 0045）。
  arrange: (steps: FlowSteps) => void;
};

type Options = {
  // RoomDO から届いた並び（useRoomState が持つ）。
  flowSteps: FlowSteps | null;
  connected: boolean;
  blocked: boolean;
  send: (message: ClientMessage) => boolean;
  // 失敗を、欄やボタンのそばの表示へ渡す。
  onFailure: (message: string) => void;
  // 待ちを過ぎて失敗と伝えた変更が、後から通ったと届いたとき。伝えた失敗を取り下げる。
  onRecovered?: (message: string) => void;
};

// 開始待ちでステップを並べ替える。中の参加者なら誰でも変えられ、結果は全員へ届く（ADR 0025・0045）。
export function useFlowSteps({
  flowSteps,
  connected,
  blocked,
  send,
  onFailure,
  onRecovered,
}: Options): FlowStepsControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const t = useTranslations("app.lobbyFlow");
  const { value, change, ...controls } = useLobbySetting<FlowSteps | null>({
    value: flowSteps,
    connected,
    blocked,
    send,
    onFailure,
    onRecovered,
    toMessage: (next, operationId) => ({
      type: "room:flow-steps",
      steps: next ?? [],
      operationId,
    }),
    isSupported: (snapshot) => snapshot.flowSteps !== undefined,
    changedOperationId: (message) =>
      message.type === "room:flow-steps-changed" ? message.operationId : null,
    failedMessage: t("arrangeFailed"),
  });
  return {
    flowSteps: value,
    ...controls,
    arrange(steps) {
      change(steps);
    },
  };
}
