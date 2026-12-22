"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isSoloDemo } from "@/lib/room-client/solo-demo";
import type { DemoAction } from "./demo-step";

/** ステップが切り替わって空の画面が見えてから、見本が入るまでの間。 */
export const SOLO_FILL_DELAY_MS = 900;
// 見本が届かないとき、待たせ続けずに押せるボタンへ戻すまでの間。
const SOLO_FILL_GIVE_UP_MS = 5_000;

const subscribe = () => () => undefined;

/** このタブが 1 人で見るデモとして作ったルームか。控えはタブにあるので、サーバーの描画では false。 */
export function useSoloDemo(roomId: string | undefined): boolean {
  return useSyncExternalStore(
    subscribe,
    () => roomId !== undefined && isSoloDemo(roomId),
    () => false,
  );
}

/**
 * 1 人で見るデモで、ステップに入るたびに見本を 1 回だけ自動で入れる。
 * 取り消した見本を入れ直さないよう、同じステップでは二度入れない。戻り値は、見本を待っている間か。
 */
export function useSoloDemoFill({
  solo,
  action,
  disabled,
  phaseRevision,
  onFill,
  until = null,
}: {
  solo: boolean;
  action: DemoAction | null;
  disabled: boolean;
  phaseRevision: number;
  onFill: () => void;
  /** 見本を入れる時刻。渡さなければ、ステップに入ってすぐ入れる。 */
  until?: number | null;
}): boolean {
  const filledRevision = useRef<number | null>(null);
  const [manualRevision, setManualRevision] = useState<number | null>(null);
  const onFillRef = useRef(onFill);
  onFillRef.current = onFill;
  const waiting = solo && action === "fill" && manualRevision !== phaseRevision;
  // 見本が入った状態で入り直したとき（再読み込み・前のステップへ戻る）も、もう入れたものとして扱う。
  useEffect(() => {
    if (solo && action !== null && action !== "fill")
      filledRevision.current = phaseRevision;
  }, [solo, action, phaseRevision]);
  useEffect(() => {
    if (!waiting || disabled) return;
    if (filledRevision.current === phaseRevision) {
      setManualRevision(phaseRevision);
      return;
    }
    const delay =
      until === null ? SOLO_FILL_DELAY_MS : Math.max(0, until - Date.now());
    const fill = setTimeout(() => {
      filledRevision.current = phaseRevision;
      onFillRef.current();
    }, delay);
    const giveUp = setTimeout(
      () => setManualRevision(phaseRevision),
      delay + SOLO_FILL_GIVE_UP_MS - SOLO_FILL_DELAY_MS,
    );
    return () => {
      clearTimeout(fill);
      clearTimeout(giveUp);
    };
  }, [waiting, disabled, phaseRevision, until]);
  return waiting;
}
