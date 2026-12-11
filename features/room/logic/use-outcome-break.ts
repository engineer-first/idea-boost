"use client";

import { useCallback, useState } from "react";
import type { ClientMessage, ServerMessage } from "@/contracts/room-protocol";

export type OutcomeBreakControls = {
  /** 本人が一区切りの案内をもう見たか。続きのルームでなければ undefined。 */
  seen: boolean | undefined;
  /** 案内を出したら呼ぶ。サーバーに本人の分として覚えてもらう。送れたときだけ見たことにする。 */
  markSeen: () => void;
};

/** 完了して成果の盤面に着いた人ごとに、最初の 1 回だけ「一区切り」の案内を出すための状態。 */
export function useOutcomeBreak(
  send: (message: ClientMessage) => boolean,
): OutcomeBreakControls & {
  applyMessage: (message: ServerMessage) => boolean;
} {
  const [seen, setSeen] = useState<boolean | undefined>(undefined);
  const markSeen = useCallback(() => {
    // 切れていて送れなければ見たことにせず、つながり直したときに呼ぶ側がもう一度送る。
    if (send({ type: "outcome-break:seen" })) setSeen(true);
  }, [send]);
  const applyMessage = useCallback((message: ServerMessage): boolean => {
    if (message.type === "snapshot") {
      // 一度見た後に再接続して古い状態が届いても、このタブでは出し直さない。
      setSeen((current) =>
        current === true ? true : message.outcomeBreakSeen,
      );
      return false;
    }
    if (message.type === "outcome-break:updated") {
      setSeen(true);
      return true;
    }
    return false;
  }, []);
  return { seen, markSeen, applyMessage };
}
