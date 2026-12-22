"use client";

import { useEffect, useRef, useState } from "react";
import type { DemoAction } from "./demo-step";
import { useSoloDemoFill } from "./use-solo-demo";

/** 触った所。tool はシール・はんこの台、board はそれ以外の盤面、move はマウスを動かしただけ。 */
export type SoloDemoTouch = "board" | "tool" | "move";

// 自分の番で、見本を入れずに待つ長さ。触らない人は待たせず、手を出した人は急かさない。
const IDLE_MS = 6_000;
const TOUCH_MS = { board: 8_000, tool: 20_000, move: 8_000 } satisfies Record<
  SoloDemoTouch,
  number
>;
// 最後に自分の票を貼ってから、残りの票が入るまで。続けて貼る間を残す。
const VOTED_MS = 2_000;

/**
 * 1 人で見るデモの進み方。ふだんは見本をすぐ入れ、自分の番（アイデアの投票と決定）だけは、
 * 触ったかどうかで待つ長さを変える。待ち方だけを決め、一度だけ入れることは useSoloDemoFill が守る。
 */
export function useSoloDemoTurn({
  solo,
  ownTurn,
  action,
  disabled,
  phaseRevision,
  votes,
  onFill,
}: {
  solo: boolean;
  ownTurn: boolean;
  action: DemoAction | null;
  disabled: boolean;
  phaseRevision: number;
  /** 今のステップで自分が貼った票の数。 */
  votes: number;
  onFill: () => void;
}): {
  /** 見本を待っている間か。 */
  filling: boolean;
  /** 自分で押すのを待っている間か。 */
  ownTurn: boolean;
  touch: (kind: SoloDemoTouch) => void;
} {
  // ルームの状態が届く前（null）は、まだ何も決まっていない。
  const settled = action !== null && action !== "fill";
  const [turn, setTurn] = useState({
    revision: phaseRevision,
    until: null as number | null,
    votes,
    // 見本が入る前に、自分の票を貼ったか。使い切っても、ほかの人の票は見本で入れる。
    voted: false,
    filled: settled,
  });
  let current = turn;
  if (current.revision !== phaseRevision)
    current = {
      revision: phaseRevision,
      until: null,
      votes,
      voted: false,
      filled: settled,
    };
  if (current.votes !== votes)
    current = {
      ...current,
      votes,
      ...(votes > current.votes && !current.filled
        ? { voted: true, until: Date.now() + VOTED_MS }
        : {}),
    };
  const waitsOwn = solo && ownTurn && action !== null && !current.filled;
  const restOfVotes = waitsOwn && current.voted && action === "next";
  // 自分で決めた・使い切った後に取り消しても、見本を入れ直さない。
  if (waitsOwn && settled && !restOfVotes)
    current = { ...current, filled: true };
  if (current !== turn) setTurn(current);

  const counting = waitsOwn && !disabled;
  const unset = current.until === null;
  useEffect(() => {
    if (!counting || !unset) return;
    setTurn((value) =>
      value.until === null ? { ...value, until: Date.now() + IDLE_MS } : value,
    );
  }, [counting, unset]);

  const until = waitsOwn ? current.until : null;
  const filling = useSoloDemoFill({
    solo,
    action: restOfVotes ? "fill" : action,
    disabled: disabled || (waitsOwn && until === null),
    phaseRevision,
    until,
    onFill: () => {
      setTurn((value) => ({ ...value, filled: true }));
      onFill();
    },
  });

  const waitsOwnRef = useRef(waitsOwn);
  waitsOwnRef.current = waitsOwn;
  return {
    filling: filling && !restOfVotes,
    ownTurn: waitsOwn && filling && !restOfVotes,
    touch: (kind) => {
      if (!waitsOwnRef.current) return;
      const until = Date.now() + TOUCH_MS[kind];
      setTurn((value) =>
        // 票を貼った後もマウスは動くので、動きだけでは残りの票の 2 秒を延ばさない。
        (kind === "move" && value.voted) ||
        (value.until !== null && value.until >= until)
          ? value
          : { ...value, until },
      );
    },
  };
}
