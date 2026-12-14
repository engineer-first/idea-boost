"use client";

import { useTranslations } from "next-intl";
import { type CSSProperties, useLayoutEffect, useRef } from "react";
import type { Carryover } from "@/contracts/room-protocol";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { getPaperShadow } from "@/lib/paper-shadow";
import { PHASE_MARKERS } from "../logic/phase-labels";
import type { PhaseTransition } from "../logic/use-phase-transition";
import styles from "./phase-transition-overlay.module.css";

export type PhaseTransitionOverlayProps = PhaseTransition & {
  /** 前のフェーズで決めた物。次の盤面へ運ぶ様子を見せる。 */
  carryover?: Carryover | null;
  /** 「視差効果を減らす」設定。盤面は動かさず、フェーズ名を短く出すだけにする。 */
  reduced?: boolean;
  /**
   * 次の盤面で決めた物が出る欄（「決定した課題」など）の今の画面上の箱。
   * 動きの間は隠れていても置かれているので、着く位置と大きさをそれに合わせる。
   */
  getLandingRect?: () => DOMRect | null;
};

// フェーズの変わり目（課題 → 問い、問い → アイデア）で、盤面の上に重ねる一続きの動き。
// 盤面そのもの（引く・横に移る・寄る）は PhaseTransitionStage が本物の盤面で動かし、
// ここは同じカメラの動きに乗せて、決めた物を前の盤面から次の盤面の「決定した課題」の位置へ運ぶ。
// 押せる物を持たず、下の盤面への操作を止めない。長さと消すタイミングは usePhaseTransition が持つ。
export function PhaseTransitionOverlay({
  from,
  to,
  carryover = null,
  reduced = false,
  getLandingRect,
}: PhaseTransitionOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  // 描く前に測り、運ぶ途中で着く所が変わらないよう動きの始めに一度だけ決める。
  const getLandingRectRef = useRef(getLandingRect);
  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const landing = getLandingRectRef.current?.();
    if (!overlay || !landing || landing.width <= 0 || landing.height <= 0)
      return;
    const origin = overlay.getBoundingClientRect();
    overlay.style.setProperty(
      "--landing-screen-x",
      `${landing.left - origin.left}px`,
    );
    overlay.style.setProperty(
      "--landing-screen-y",
      `${landing.top - origin.top}px`,
    );
    overlay.style.setProperty("--landing-screen-width", `${landing.width}px`);
    overlay.style.setProperty("--landing-screen-height", `${landing.height}px`);
  }, []);
  const t = useTranslations("app.boardPhaseTransition");
  const tLocation = useTranslations("app.boardLocation");
  const toName = tLocation(
    `phaseNames.${to}` as Parameters<typeof tLocation>[0],
  );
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
      ref={overlayRef}
      className={styles.overlay}
      data-testid="phase-transition-overlay"
      data-motion="full"
      role="status"
      style={{ "--from": from - 1, "--to": to - 1 } as CSSProperties}
    >
      <span className="sr-only">{announcement}</span>
      {carryover && (
        <div className={styles.zoom} aria-hidden="true">
          <div className={styles.pan}>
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
          </div>
        </div>
      )}
    </div>
  );
}
