"use client";

import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import type { Carryover, NoteColor } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { getPaperShadow } from "@/lib/paper-shadow";
import { PHASE_MARKERS, PHASE_NUMBERS } from "../logic/phase-labels";
import type { PhaseTransition } from "../logic/use-phase-transition";
import styles from "./phase-transition-overlay.module.css";

export type PhaseTransitionOverlayProps = PhaseTransition & {
  /** 前のフェーズで決めた物。次の盤面へ運ぶ様子を見せる。 */
  carryover?: Carryover | null;
  /** 「視差効果を減らす」設定。盤面は動かさず、フェーズ名を短く出すだけにする。 */
  reduced?: boolean;
};

// フェーズの変わり目（課題 → 問い、問い → アイデア）で、盤面の上に重ねる一続きの動き。
// 今の盤面から引いて（ズームアウト）、横に並ぶ①課題・②問い・③アイデアの盤面を見せ、
// 決めた物を運びながら次の盤面へ移り、寄って（ズームイン）新しい盤面に戻す。
// 押せる物を持たず、下の盤面への操作を止めない。長さと消すタイミングは usePhaseTransition が持つ。
export function PhaseTransitionOverlay({
  from,
  to,
  carryover = null,
  reduced = false,
}: PhaseTransitionOverlayProps) {
  const t = useTranslations("app.boardPhaseTransition");
  const tLocation = useTranslations("app.boardLocation");
  const phaseName = (phase: 1 | 2 | 3) =>
    tLocation(`phaseNames.${phase}` as Parameters<typeof tLocation>[0]);
  const toName = phaseName(to);
  const announcement = t("announcement", { phase: toName });

  if (reduced)
    return (
      <div
        className={`${styles.overlay} ${styles.reduced}`}
        data-testid="phase-transition-overlay"
        data-motion="reduced"
        role="status"
      >
        <p className={styles.reducedTitle}>
          <span aria-hidden="true">{PHASE_MARKERS[to]} </span>
          {toName}
          <span className="sr-only">{announcement}</span>
        </p>
      </div>
    );

  const colorStyle = carryover?.color
    ? NOTE_COLOR_STYLES[carryover.color]
    : NOTE_COLOR_STYLES.yellow;
  return (
    <div
      className={styles.overlay}
      data-testid="phase-transition-overlay"
      data-motion="full"
      role="status"
      style={{ "--from": from - 1, "--to": to - 1 } as CSSProperties}
    >
      <span className="sr-only">{announcement}</span>
      <div className={styles.zoom} aria-hidden="true">
        <div className={styles.pan}>
          {PHASE_NUMBERS.map((phase) => (
            <section
              key={phase}
              className={styles.frame}
              data-phase={phase}
              data-role={
                phase === from ? "from" : phase === to ? "to" : undefined
              }
              style={{ "--index": phase - 1 } as CSSProperties}
            >
              <p className={styles.frameLabel}>
                {PHASE_MARKERS[phase]} {phaseName(phase)}
              </p>
              {phase === from && (
                <div className={styles.sketch}>
                  {SKETCH_NOTES.map((color, note) => (
                    <span
                      // 並びは固定で、入れ替わらない。
                      // biome-ignore lint/suspicious/noArrayIndexKey: 形だけの飾り
                      key={note}
                      className={styles.sketchNote}
                      style={
                        {
                          "--note": note,
                          backgroundColor:
                            NOTE_COLOR_STYLES[color].backgroundColor,
                        } as CSSProperties
                      }
                    />
                  ))}
                </div>
              )}
              {phase === to && (
                <p className={styles.title}>
                  <span className={styles.titleMarker}>
                    {PHASE_MARKERS[phase]}
                  </span>
                  {toName}
                  <span className={styles.lead}>
                    {t("lead", { phase: toName })}
                  </span>
                </p>
              )}
              {phase < 3 && <span className={styles.arrow} />}
            </section>
          ))}
          {carryover && (
            <div
              className={styles.carryover}
              data-testid="phase-transition-carryover"
              style={
                {
                  backgroundColor: colorStyle.backgroundColor,
                  color: colorStyle.foregroundColor,
                  boxShadow: getPaperShadow(carryover.noteId, {
                    isLifted: true,
                  }),
                } as CSSProperties
              }
            >
              <span className={styles.carryoverLabel}>
                {t(`carried.${from}` as Parameters<typeof t>[0])}
              </span>
              <span className={styles.carryoverText}>{carryover.content}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// 前の盤面に貼ってあった付箋を、形だけで示す（本文は出さない）。
const SKETCH_NOTES = [
  "yellow",
  "blue",
  "pink",
  "green",
  "yellow",
  "amber",
] as const satisfies readonly NoteColor[];
