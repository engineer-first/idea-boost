import { useMemo } from "react";
import type { ClientMessage } from "@/contracts/room-protocol";

/** タイマーの操作。送るだけで、残り時間はサーバーから届いた物で描く。 */
export function useTimerActions(send: (message: ClientMessage) => void) {
  return useMemo(
    () => ({
      onTimerStart: (durationMs: number) =>
        send({ type: "timer:start", durationMs }),
      onTimerPause: () => send({ type: "timer:pause" }),
      onTimerResume: () => send({ type: "timer:resume" }),
      onTimerExtend: () => send({ type: "timer:extend" }),
      onTimerStop: () => send({ type: "timer:stop" }),
      onTimerReset: () => send({ type: "timer:reset" }),
    }),
    [send],
  );
}
