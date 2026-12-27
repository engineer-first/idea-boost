"use client";

import { CornerUpLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Hint } from "@/components/ui/tooltip";
import type { RoomPhase } from "@/contracts/phase";
import { nextLabelKeyOf } from "../logic/advance-notice";
import { PHASE_MARKERS } from "../logic/phase-labels";
import { BoardFlowSteps } from "./board-flow-steps";
import styles from "./board-location.module.css";
import { useCustomMapStepName } from "./idea-map-settings-context";
import type { PhaseStepTrailRestartWriting } from "./phase-step-trail";
import { RestartWritingConfirmDialog } from "./restart-writing-confirm-dialog";
import {
  stepNameKeyAt,
  useBoardFlowSteps,
  useBoardFlowStepsKnown,
} from "./skipped-steps-context";

// 中央のステップバーが出る幅。board-location.module.css の narrowOnly の切り替えと揃える。
const WIDE_QUERY = "(width >= 900px)";

type LocationState = "compact" | "expanded";
export type BoardLocationProps = {
  phase: RoomPhase;
  outcomePublished?: boolean;
  // 畳んだ現在地ボタンの右に並べる操作（「進め方」）。カードの高さは増やさない。
  action?: ReactNode;
  // 中央のステップバーが出る広い画面（900px 以上）では、現在のステップ・全体の流れ・進め方を
  // ステップバーから開けるので、重ねて示さないよう現在地カードごと出さない。
  narrowOnly?: boolean;
  /** スマホ縦の上の帯（案 B）は、ステップの並びを帯に出すので、ここはヒントのボタンだけにする。 */
  actionOnly?: boolean;
  // 渡したときは、現在地ボタンの左に「↶ 個人」を並べ、押して個人に戻って書き足せる（確認つき）。
  // 広い画面のステップバーの「↶ 個人」と同じ操作を、ステップバーを出さない画面で上部に置く（#2036）。
  restartWriting?: PhaseStepTrailRestartWriting;
};

// 今のステップの名前（例：課題に対する問い（個人））。ステップの外と、並びが届く前は null。
export function useFullStepName(phase: RoomPhase): string | null {
  const t = useTranslations("app.boardLocation");
  const flowSteps = useBoardFlowSteps();
  const flowKnown = useBoardFlowStepsKnown();
  const customMapStepName = useCustomMapStepName();
  if (phase.kind !== "step" || !flowKnown) return null;
  const key = stepNameKeyAt(flowSteps, phase);
  return key === "3-3" && customMapStepName
    ? customMapStepName
    : t(`fullSteps.${key}` as Parameters<typeof t>[0]);
}

export function BoardLocation({
  phase,
  outcomePublished = false,
  action,
  narrowOnly = false,
  actionOnly = false,
  restartWriting,
}: BoardLocationProps) {
  const t = useTranslations("app.boardLocation");
  const translate = (key: string) => t(key as Parameters<typeof t>[0]);
  const phaseKey =
    phase.kind === "step" ? `${phase.phase}-${phase.step}` : "lobby";
  const [request, setRequest] = useState<{
    phaseKey: string;
    state: LocationState;
  }>({ phaseKey, state: "compact" });
  const state = request.phaseKey === phaseKey ? request.state : "compact";
  if (request.phaseKey !== phaseKey) setRequest({ phaseKey, state: "compact" });
  const card = useRef<HTMLFieldSetElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const lastFocused = useRef<{ element: HTMLElement; phaseKey: string } | null>(
    null,
  );
  const id = useId();
  function close(): void {
    setRequest({ phaseKey, state: "compact" });
  }
  useEffect(() => {
    const focused = lastFocused.current;
    // 工程変更で詳細内の要素が消えた場合にだけ、常設入口へ復帰する。
    if (
      focused &&
      focused.phaseKey !== phaseKey &&
      !focused.element.isConnected &&
      document.activeElement === document.body
    ) {
      trigger.current?.focus({ preventScroll: true });
    }
  }, [phaseKey]);
  useEffect(() => {
    if (!narrowOnly || state === "compact" || !window.matchMedia) return;
    // 開いたまま広い画面へ変わるとカードは見えなくなるので閉じ、Escape や外側クリックを奪わない。
    const wide = window.matchMedia(WIDE_QUERY);
    function closeWhenWide(event: { matches: boolean }): void {
      if (event.matches) setRequest({ phaseKey, state: "compact" });
    }
    closeWhenWide(wide);
    wide.addEventListener("change", closeWhenWide);
    return () => wide.removeEventListener("change", closeWhenWide);
  }, [narrowOnly, state, phaseKey]);
  useEffect(() => {
    if (state === "compact") return;
    function outside(event: Event): void {
      if (
        !(event.target instanceof Node) ||
        card.current?.contains(event.target)
      )
        return;
      // 元の付箋クリックやドラッグは消費しない。
      setRequest({ phaseKey, state: "compact" });
    }
    function handleEscape(event: KeyboardEvent): void {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setRequest({ phaseKey, state: "compact" });
      trigger.current?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("click", outside, true);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("click", outside, true);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [state, phaseKey]);

  const title =
    phase.kind === "step"
      ? translate(`phaseTitles.${phase.phase}`)
      : t("waiting");
  const phaseName =
    phase.kind === "step" ? translate(`phaseNames.${phase.phase}`) : title;
  // 並べ替えたルームは、その位置の種類の名前で示す（ADR 0045）。
  const flowSteps = useBoardFlowSteps();
  // 並びが届く前は、既定の並びから出したステップの名前・次が違う進み方のことがある。
  // 既定の並びに無い位置（2-5）は名前も引けないので、見える文字にも読み上げ名にも出さない。
  const flowKnown = useBoardFlowStepsKnown();
  const stepLabel =
    phase.kind === "step" && flowKnown
      ? translate(`stepNames.${stepNameKeyAt(flowSteps, phase)}`)
      : "\u00a0";
  const fullStepLabel = useFullStepName(phase);
  // フリーボードは 3 つのフェーズを通らず、名前だけの札は役に立たないので出さない（2026-12-12 のオーナーの指摘）。
  if (phase.kind === "free") return null;
  if (actionOnly)
    return action ? (
      // 右端の「…」（board-control-hud）と同じ枠・角丸・大きさにして、1 段の両端でそろえる。
      <div
        className="board-hud pointer-events-auto relative flex shrink-0 rounded-xl border border-border bg-background p-1 shadow-tool"
        data-testid="board-location-slot"
      >
        {action}
      </div>
    ) : null;
  return (
    <div
      className={styles.slot}
      data-narrow-only={narrowOnly || undefined}
      data-testid="board-location-slot"
    >
      <fieldset
        aria-label={t("currentLocation")}
        ref={card}
        className={`${styles.card} board-hud`}
        data-state={state}
        data-location-open={state !== "compact"}
        data-testid="board-location-card"
        onFocusCapture={(event) => {
          if (event.target instanceof HTMLElement)
            lastFocused.current = { element: event.target, phaseKey };
        }}
        onBlur={(event) => {
          if (
            event.relatedTarget !== null &&
            !event.currentTarget.contains(event.relatedTarget)
          )
            close();
        }}
      >
        <div className={styles.row}>
          {phase.kind === "step" && restartWriting ? (
            <RestartWritingConfirmDialog
              key={restartWriting.resetKey}
              phaseNumber={phase.phase}
              disabled={restartWriting.disabled}
              pending={restartWriting.pending}
              onConfirm={restartWriting.onConfirm}
              renderTrigger={({ label, disabled, busy }) => (
                <Hint label={label}>
                  <button
                    type="button"
                    aria-label={label}
                    disabled={disabled}
                    aria-busy={busy || undefined}
                    // 全体の流れを開いている間は、現在地の操作に集中できるよう隠す（「進め方」と同じ）。
                    aria-hidden={state !== "compact" || undefined}
                    inert={state !== "compact"}
                    data-hidden={state !== "compact"}
                    className={styles.restart}
                    data-testid="board-location-restart"
                  >
                    <CornerUpLeft aria-hidden="true" strokeWidth={2.5} />
                    {translate(`stepNames.${phase.phase}-1`)}
                  </button>
                </Hint>
              )}
            />
          ) : null}
          <button
            ref={trigger}
            type="button"
            aria-expanded={state !== "compact"}
            aria-controls={`${id}-detail`}
            data-testid="board-location-trigger"
            className={styles.trigger}
            onClick={() => {
              if (state !== "compact") {
                close();
                return;
              }
              setRequest({ phaseKey, state: "expanded" });
            }}
          >
            {/* 見える文字は幅で変わるので、名前は中身から作り、音声操作で見えている文字を言えば押せるようにする。 */}
            <span className="sr-only">{t("currentLocationPrefix")}</span>
            <span className={styles.currentAction}>
              {phase.kind === "step" ? (
                <>
                  <span className={styles.currentPhase}>
                    {PHASE_MARKERS[phase.phase]}
                    <span className={styles.phaseName}>{phaseName}</span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={`${styles.separator} text-muted-foreground`}
                  >
                    ｜
                  </span>
                  <span
                    className={styles.currentStep}
                    data-testid="board-location-step"
                  >
                    {stepLabel}
                  </span>
                </>
              ) : (
                <span className={styles.currentPhase}>{title}</span>
              )}
              {phase.kind === "step" && flowKnown && !outcomePublished && (
                <span className={styles.next}>
                  {t("next")}
                  {translate(`nextLabels.${nextLabelKeyOf(phase, flowSteps)}`)}
                </span>
              )}
            </span>
            <span className="sr-only">
              {fullStepLabel !== null
                ? t("currentLocationToggle", {
                    phase: title,
                    step: fullStepLabel,
                    action: t(state === "compact" ? "open" : "close"),
                  })
                : t("currentLocationLobby", {
                    action: t(state === "compact" ? "open" : "close"),
                  })}
            </span>
            <svg
              aria-hidden="true"
              viewBox="0 0 12 12"
              className={styles.disclosure}
              data-expanded={state !== "compact"}
            >
              <path d="M2 4h8L6 8z" fill="currentColor" />
            </svg>
          </button>
          {/* 全体の流れを開いている間は幅だけ残して隠し、Tabで手順へ進める。 */}
          {action ? (
            <span
              className={styles.action}
              aria-hidden={state !== "compact" || undefined}
              inert={state !== "compact"}
              data-hidden={state !== "compact"}
            >
              {action}
            </span>
          ) : null}
        </div>
        {state !== "compact" ? (
          <section
            id={`${id}-detail`}
            aria-label={t("flowAria")}
            className={styles.detail}
          >
            <BoardFlowSteps phase={phase} />
          </section>
        ) : null}
      </fieldset>
    </div>
  );
}
