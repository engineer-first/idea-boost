"use client";

import { CornerUpLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { RoomPhase } from "@/contracts/phase";
import { nextLabelKeyOf } from "../logic/advance-notice";
import { PHASE_MARKERS } from "../logic/phase-labels";
import { usePhoneBoard } from "../logic/use-wide-board";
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
  // 渡したときは、現在地ボタンの左に「↶ 個人」を並べ、押して個人に戻って書き足せる（確認つき）。
  // 広い画面のステップバーの「↶ 個人」と同じ操作を、ステップバーを出さない画面で上部に置く（#2036）。
  restartWriting?: PhaseStepTrailRestartWriting;
};

export function BoardLocation({
  phase,
  outcomePublished = false,
  action,
  narrowOnly = false,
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
  // 開始待ちで外したステップは、進み具合の数にも入れない。
  // アイデアから始めた部屋は、通らない課題・問いのフェーズのステップも数えない。
  // 並べ替えたルームは、その並びの順に数え、その位置の種類の名前で示す（ADR 0045）。
  const flowSteps = useBoardFlowSteps();
  // 並びが届く前は、既定の並びから出したステップの名前・次・進み具合が違う進み方のことがある。
  const flowKnown = useBoardFlowStepsKnown();
  const currentPosition =
    phase.kind === "step"
      ? flowSteps.findIndex(
          (item) => item.phase === phase.phase && item.step === phase.step,
        ) + 1
      : 0;
  const stepLabel =
    phase.kind === "step"
      ? translate(`stepNames.${stepNameKeyAt(flowSteps, phase)}`)
      : "";
  const customMapStepName = useCustomMapStepName();
  // スマホ縦は上端をタイマーのゲージに使うので、進み具合の線は出さない。全体の流れは札を開いて見る。
  const isPhoneBoard = usePhoneBoard();
  const fullStepLabel =
    phase.kind === "step"
      ? stepNameKeyAt(flowSteps, phase) === "3-3" && customMapStepName
        ? customMapStepName
        : translate(`fullSteps.${stepNameKeyAt(flowSteps, phase)}`)
      : title;
  // フリーボードは 3 つのフェーズを通らないので、名前だけを出し、流れを開く入口は置かない。
  if (phase.kind === "free")
    return (
      <div
        className={styles.slot}
        data-narrow-only={narrowOnly || undefined}
        data-testid="board-location-slot"
      >
        <div
          className={`${styles.card} board-hud`}
          data-state="compact"
          data-testid="board-location-card"
        >
          <div className={styles.row}>
            <span className={`${styles.static} ${styles.currentAction}`}>
              <span className={styles.currentStep}>{t("free")}</span>
            </span>
            <div className={styles.action}>{action}</div>
          </div>
        </div>
      </div>
    );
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
                <button
                  type="button"
                  aria-label={label}
                  title={label}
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
              )}
            />
          ) : null}
          <button
            ref={trigger}
            type="button"
            aria-label={
              phase.kind === "step"
                ? t("currentLocationToggle", {
                    phase: `${PHASE_MARKERS[phase.phase]} ${title}`,
                    step: fullStepLabel,
                    action: t(state === "compact" ? "open" : "close"),
                  })
                : t("currentLocationLobby", {
                    phase: title,
                    action: t(state === "compact" ? "open" : "close"),
                  })
            }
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
                    {flowKnown ? stepLabel : "\u00a0"}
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
            <svg
              aria-hidden="true"
              viewBox="0 0 12 12"
              className={styles.disclosure}
              data-expanded={state !== "compact"}
            >
              <path d="M2 4h8L6 8z" fill="currentColor" />
            </svg>
            {phase.kind === "step" && flowKnown && !isPhoneBoard ? (
              <span
                role="progressbar"
                aria-label={t("progressLabel")}
                aria-valuemin={0}
                aria-valuemax={flowSteps.length}
                aria-valuenow={currentPosition}
                aria-valuetext={t("progressText", {
                  total: flowSteps.length,
                  current: currentPosition,
                  step: fullStepLabel,
                })}
                className={styles.progressRail}
                data-testid="board-progress-rail"
              >
                {flowSteps.map((item, index) => (
                  <span
                    key={`${item.phase}-${item.step}`}
                    aria-hidden="true"
                    data-phase-start={item.phase !== 1 && item.step === 1}
                    data-reached={index < currentPosition}
                    data-current={index + 1 === currentPosition}
                  />
                ))}
              </span>
            ) : null}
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
