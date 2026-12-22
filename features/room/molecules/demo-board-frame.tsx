"use client";

import { type ReactNode, type RefObject, useRef } from "react";
import { DotVoteAutoHoldContext } from "@/features/dot-vote";
import type { SoloDemoTouch } from "../logic/use-solo-demo-turn";
import styles from "./demo-bar.module.css";
import { DemoLeadsNextContext } from "./demo-bar-context";
import { DemoNextReserve } from "./demo-next-reserve";

// マウスの動きを数える間隔。動くたびに数えると、盤面を何度も描き直す。
const MOVE_INTERVAL_MS = 500;

/** ルームの外枠。デモの間だけ、盤面の中の部品へデモの決まりを配る。デモでなければ何も変えない。 */
export function DemoBoardFrame({
  boardRef,
  leadsNext,
  autoHoldVote,
  writingSamples,
  onTouch,
  className,
  children,
}: {
  boardRef: RefObject<HTMLDivElement | null>;
  /** デモの帯に、次に押すボタンが出ているか。 */
  leadsNext: boolean;
  /** 投票を、イチオシを持った状態から始めるか。 */
  autoHoldVote: boolean;
  /** 見本の付箋が 1 枚ずつ並ぶ間か。 */
  writingSamples: boolean;
  onTouch: (kind: SoloDemoTouch) => void;
  className: string;
  children: ReactNode;
}) {
  const movedAt = useRef(Number.NEGATIVE_INFINITY);
  const touch = (target: EventTarget, moved = false) => {
    // デモの帯そのものは数えない（押せばすぐ進む）。
    if (!(target instanceof Element) || target.closest("[data-demo-bar]"))
      return;
    if (moved) {
      movedAt.current = Date.now();
      onTouch("move");
      return;
    }
    onTouch(
      target.closest('[data-vote-palette], [data-testid="phase-loop-hud"]')
        ? "tool"
        : "board",
    );
  };
  return (
    <DemoLeadsNextContext value={leadsNext}>
      <DotVoteAutoHoldContext value={autoHoldVote}>
        <div
          ref={boardRef}
          data-demo-next={leadsNext || undefined}
          data-demo-writing={writingSamples || undefined}
          onPointerDownCapture={(event) => touch(event.target)}
          // 押さずに読んでいる人も、マウスを動かしている間は急かさない。
          onPointerMoveCapture={(event) => {
            if (
              event.pointerType === "mouse" &&
              Date.now() - movedAt.current >= MOVE_INTERVAL_MS
            )
              touch(event.target, true);
          }}
          onKeyDownCapture={(event) => touch(event.target)}
          className={`${styles.board} ${className}`}
        >
          {children}
          {leadsNext ? <DemoNextReserve boardRef={boardRef} /> : null}
        </div>
      </DotVoteAutoHoldContext>
    </DemoLeadsNextContext>
  );
}
