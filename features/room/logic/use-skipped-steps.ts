"use client";

import { useTranslations } from "next-intl";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";
import {
  SKIPPABLE_STEP_KEYS,
  type SkippableStepKey,
  type SkippedSteps,
} from "@/contracts/skipped-steps";
import { useLobbySetting } from "./use-lobby-setting";

export type SkippedStepsControls = {
  // サーバーの値に、まだ返事の来ていない自分の変更を重ねたもの。
  skippedSteps: SkippedSteps;
  disabled: boolean;
  // ステップを外す・戻すを切り替える。
  toggle: (key: SkippableStepKey) => void;
  // 外すステップを丸ごと置き換える（作るときに選んだ流れの見本を当てる）。
  replace: (skippedSteps: SkippedSteps) => void;
};

type Options = {
  // RoomDO から届いた値（useRoomState が持つ）。
  skippedSteps: SkippedSteps;
  connected: boolean;
  blocked: boolean;
  send: (message: ClientMessage) => boolean;
  // 失敗を、欄やボタンのそばの表示へ渡す。
  onFailure: (message: string) => void;
  // 待ちを過ぎて失敗と伝えた変更が、後から通ったと届いたとき。伝えた失敗を取り下げる。
  onRecovered?: (message: string) => void;
};

// 開始待ちでステップを外す・戻す。中の参加者なら誰でも変えられ、結果は全員へ届く（ADR 0025）。
export function useSkippedSteps({
  skippedSteps,
  connected,
  blocked,
  send,
  onFailure,
  onRecovered,
}: Options): SkippedStepsControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const t = useTranslations("app.lobbyFlow");
  const { value, change, ...controls } = useLobbySetting({
    value: skippedSteps,
    connected,
    blocked,
    send,
    onFailure,
    onRecovered,
    toMessage: (next, operationId) => ({
      type: "room:skipped-steps",
      skippedSteps: next,
      operationId,
    }),
    isSupported: (snapshot) => snapshot.skippedSteps !== undefined,
    changedOperationId: (message) =>
      message.type === "room:skipped-steps-changed"
        ? message.operationId
        : null,
    failedMessage: t("skipFailed"),
  });
  return {
    skippedSteps: value,
    ...controls,
    replace(next) {
      change(SKIPPABLE_STEP_KEYS.filter((key) => next.includes(key)));
    },
    toggle(key) {
      const skipped = value.includes(key);
      change(
        SKIPPABLE_STEP_KEYS.filter((candidate) =>
          candidate === key ? !skipped : value.includes(candidate),
        ),
      );
    },
  };
}
