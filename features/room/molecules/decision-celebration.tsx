"use client";

import { useEffect } from "react";
import type { NoteColor } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import {
  createBurst,
  createRing,
  emitParticles,
} from "../logic/particle-burst";

export type DecisionCelebrationProps = {
  noteId: string;
  /** 参加者の色。紙吹雪の色に使う。 */
  colors: readonly NoteColor[];
};

/** 決まった付箋から、参加者の色の紙吹雪を広げる。決定が届いたときに1度だけ置く。 */
export function DecisionCelebration({
  noteId,
  colors,
}: DecisionCelebrationProps) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: 参加者が増減しても、決定1回につき1度だけ広げる。
  useEffect(() => {
    // はんこが紙に着く時（sticky-note.css の 0.28 秒）に弾けさせる。
    const timer = setTimeout(() => {
      const note = document.querySelector(
        `[data-testid="note-card"][data-note-id="${CSS.escape(noteId)}"]`,
      );
      const box = note?.getBoundingClientRect();
      // 付箋が画面の外にある人にも届くよう、いちばん近い画面の端から広げる。
      const clamp = (value: number, max: number) =>
        Math.min(max, Math.max(0, value));
      const x = clamp(
        box ? box.left + box.width / 2 : window.innerWidth / 2,
        window.innerWidth,
      );
      const y = clamp(
        box ? box.top + box.height / 2 : window.innerHeight / 2,
        window.innerHeight,
      );
      const papers = colors.flatMap((color) => [
        NOTE_COLOR_STYLES[color].accentColor,
        NOTE_COLOR_STYLES[color].backgroundColor,
      ]);
      emitParticles([
        createRing(
          x,
          y,
          240,
          getComputedStyle(document.documentElement).getPropertyValue(
            "--ib-color-state-decided",
          ),
        ),
        ...createBurst({
          x,
          y,
          count: 90,
          speed: 950,
          size: 15,
          life: 2,
          gravity: 600,
          shapes: papers.map((color) => ({ kind: "paper", color })),
        }),
      ]);
    }, 280);
    return () => clearTimeout(timer);
  }, [noteId]);
  return null;
}
