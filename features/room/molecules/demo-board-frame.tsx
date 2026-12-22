"use client";

import type { ReactNode, RefObject } from "react";
import { DotVoteAutoHoldContext } from "@/features/dot-vote";
import type { SoloDemoTouch } from "../logic/use-solo-demo-turn";
import styles from "./demo-bar.module.css";
import { DemoLeadsNextContext } from "./demo-bar-context";
import { DemoNextReserve } from "./demo-next-reserve";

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
  const touch = (target: EventTarget) => {
    // デモの帯そのものは数えない（押せばすぐ進む）。
    if (!(target instanceof Element) || target.closest("[data-demo-bar]"))
      return;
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
