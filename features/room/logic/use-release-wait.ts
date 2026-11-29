"use client";

import { useCallback, useEffect, useRef } from "react";
import { RELEASE_WAIT_MS } from "@/contracts/board";

// 離す合図（pointerup）より先に、ポインターの捕捉を失った・ボタンが離れた移動が届いたとき、
// 操作をすぐには取り消さず、離す合図を RELEASE_WAIT_MS だけ待つ。
// 待っても届かなければ giveUp を呼ぶ（離す合図を受け取り損ねたものとして、操作を取り消す）。
export function useReleaseWait(giveUp: (pointerId: number) => void) {
  const giveUpRef = useRef(giveUp);
  giveUpRef.current = giveUp;
  const waitRef = useRef<{
    pointerId: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  // pointerId を渡すと、そのポインターを待っているときだけ止める。
  const stop = useCallback((pointerId?: number) => {
    const current = waitRef.current;
    if (!current) return;
    if (pointerId !== undefined && current.pointerId !== pointerId) return;
    clearTimeout(current.timer);
    waitRef.current = null;
  }, []);
  const wait = useCallback((pointerId: number) => {
    if (waitRef.current !== null) return;
    waitRef.current = {
      pointerId,
      timer: setTimeout(() => {
        waitRef.current = null;
        giveUpRef.current(pointerId);
      }, RELEASE_WAIT_MS),
    };
  }, []);
  // 待っている途中で、離す合図がもう届かないと分かったとき（次の押下が届いた等）。
  const giveUpNow = useCallback(() => {
    const current = waitRef.current;
    if (!current) return;
    clearTimeout(current.timer);
    waitRef.current = null;
    giveUpRef.current(current.pointerId);
  }, []);
  const isWaiting = useCallback(
    (pointerId: number) => waitRef.current?.pointerId === pointerId,
    [],
  );
  useEffect(() => () => stop(), [stop]);
  return { wait, stop, giveUpNow, isWaiting };
}
