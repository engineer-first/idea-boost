"use client";

import { Check, ChevronDown, ChevronRight, CornerUpLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { Fragment, type Ref, useState } from "react";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Hint } from "@/components/ui/tooltip";
import { stepNameKeyOf } from "@/contracts/flow-steps";
import { type RoomStepPhase, VOTING_STEP_BY_PHASE } from "@/contracts/phase";
import { listFlowPhases } from "@/contracts/room-flow";
import { nextLabelKeyOf } from "../logic/advance-notice";
import { useFreeBoardRoom } from "../logic/free-board-room-context";
import { getPhaseProgressState, PHASE_MARKERS } from "../logic/phase-labels";
import { useStepSlide } from "../logic/use-step-slide";
import { BoardFlowSteps } from "./board-flow-steps";
import styles from "./phase-step-trail.module.css";
import { RestartWritingConfirmDialog } from "./restart-writing-confirm-dialog";
import {
  useBoardFlowSteps,
  useBoardFlowStepsKnown,
  useBoardStartPhase,
} from "./skipped-steps-context";
import { STEP_KIND_ICONS } from "./step-kind-icons";

export type PhaseStepTrailProps = {
  phase: RoomStepPhase;
  // 今のステップを押したときに進め方を開く。渡さないときは今のステップを押せない。
  onOpenGuide?: () => void;
  // 進め方を閉じたときにフォーカスを戻し、閉じる動きの行き先にする今のステップのボタン。
  guideTriggerRef?: Ref<HTMLButtonElement>;
  // タイマーが終わって次へ進める間は、今のステップから次への矢印を動かして知らせる。
  timeUp?: boolean;
  // 外枠のある部品（上部中央のテーマ・ステップの帯）の中に置くときは、帯自身の枠と影を外す。
  embedded?: boolean;
  // 渡したときは、終えた「個人」を押して個人に戻って書き足せる（確認つき）。
  restartWriting?: PhaseStepTrailRestartWriting;
};

export type PhaseStepTrailRestartWriting = {
  // 変わったら、開いていた確認を閉じて作り直す。
  resetKey: string;
  disabled: boolean;
  pending: boolean;
  onConfirm: () => void;
};

type StepState = "done" | "current" | "upcoming";

// 今のフェーズのステップの並びと現在地を、開く操作なしに常に見せる帯。
// 上の段に通るフェーズ（課題 → 問い → アイデア）、下の段に今のフェーズのステップの絵を並べる。
// 絵だけでは何をするか伝わらないので、今のステップは名前つきの札にする。ほかのステップの名前は、
// 上の段（フェーズ）を押して開く全体の流れで読める。今のステップからそのステップの進め方を開く。
// ステップは開始待ちの「全体の流れ」と同じ絵と色で、やることの種類を示す。
export function PhaseStepTrail({
  phase,
  onOpenGuide,
  guideTriggerRef,
  timeUp = false,
  embedded = false,
  restartWriting,
}: PhaseStepTrailProps) {
  // 全体の流れは、ステップが進んだら閉じて次に開くときに今のフェーズから見せる。
  const stepKey = `${phase.phase}-${phase.step}`;
  const stepsRef = useStepSlide(stepKey);
  const [flow, setFlow] = useState({ stepKey, open: false });
  // 前のステップで開いた状態は持ち越さない。元のステップへ戻っても開き直さない。
  if (flow.stepKey !== stepKey) setFlow({ stepKey, open: false });
  const flowOpen = flow.stepKey === stepKey && flow.open;
  const t = useTranslations("app.boardLocation");
  const translate = (key: string) => t(key as Parameters<typeof t>[0]);
  // 開始待ちで外したステップは並べず、並べ替えたルームはその順に並べる（ADR 0045）。
  const flowSteps = useBoardFlowSteps();
  // 並びが届く前は既定の並びが違う進み方のことがあるので、ステップを並べない。
  const flowKnown = useBoardFlowStepsKnown();
  // フリーボードから進んだ部屋は、書き出し・共有・2軸評価を通っていないので、投票と決定だけを並べる。
  const freeBoardRoom = useFreeBoardRoom();
  // アイデアから始めた部屋は、通らない課題・問いのフェーズを並べない。
  // フリーボードから進んだ部屋は 3 つのフェーズを通っていないので、今のフェーズだけを出す。
  const startPhase = useBoardStartPhase();
  const phases = freeBoardRoom ? [phase.phase] : listFlowPhases(startPhase);
  const phaseName = `${PHASE_MARKERS[phase.phase]}${translate(`phaseNames.${phase.phase}`)}`;
  return (
    <Popover
      open={flowOpen}
      onOpenChange={(open) => setFlow({ stepKey, open })}
    >
      {/* 全体の流れは帯ごとの下に開き、ステップの絵を覆わない。 */}
      <PopoverAnchor asChild>
        <div
          className={`${styles.trail} ${embedded ? styles.embedded : ""} board-hud`}
          data-testid="phase-step-trail"
        >
          <PopoverTrigger asChild>
            {/* 名前は見えているフェーズ名から作り、音声操作で見えている文字を言えば押せるようにする。 */}
            <button
              type="button"
              className={styles.phase}
              data-testid="phase-step-trail-phase"
            >
              {phases.map((number, index) => {
                const state = getPhaseProgressState(phase, number);
                return (
                  <Fragment key={number}>
                    {index > 0 ? (
                      <>
                        <span aria-hidden="true" className={styles.phaseLink} />
                        <span className="sr-only">・</span>
                      </>
                    ) : null}
                    <span className={styles.phaseItem} data-state={state}>
                      <span aria-hidden="true" className={styles.phaseNumber}>
                        {state === "completed" ? (
                          <Check aria-hidden="true" strokeWidth={3.5} />
                        ) : (
                          number
                        )}
                      </span>
                      {translate(`phaseNames.${number}`)}
                    </span>
                  </Fragment>
                );
              })}
              <span className="sr-only">
                {t("trailOpenFlow", { phase: phaseName })}
              </span>
              <ChevronDown aria-hidden="true" className={styles.disclosure} />
            </button>
          </PopoverTrigger>
          <ol
            aria-label={t("trailSteps", { phase: phaseName })}
            className={styles.steps}
            ref={stepsRef}
          >
            {/* 今を示す面。1 枚だけ置き、ステップが替わると次のタイルへ滑る。 */}
            <li
              aria-hidden="true"
              role="presentation"
              data-plate
              className={styles.plate}
            />
            {/* 開始待ちで外したステップは並べない。 */}
            {flowSteps
              .filter(
                (item) =>
                  flowKnown &&
                  item.phase === phase.phase &&
                  (!freeBoardRoom || item.step >= VOTING_STEP_BY_PHASE[3]),
              )
              .map(({ step, kind, key }) => {
                const name = translate(
                  `stepNames.${stepNameKeyOf({ phase: phase.phase, step, kind, key })}`,
                );
                const state: StepState =
                  step < phase.step
                    ? "done"
                    : step === phase.step
                      ? "current"
                      : "upcoming";
                const Icon = STEP_KIND_ICONS[kind];
                // 今のステップだけ名前を見せ、ほかは絵で示して名前は読み上げにだけ渡す。
                const label =
                  state === "current" ? (
                    <span className={styles.name}>{name}</span>
                  ) : (
                    <span className="sr-only">{name}</span>
                  );
                const content = (
                  <>
                    <span aria-hidden="true" className={styles.mark}>
                      <Icon aria-hidden="true" strokeWidth={2} />
                    </span>
                    {state === "done" ? (
                      <span
                        role="img"
                        aria-label={t("completed")}
                        className={styles.badge}
                      >
                        <Check aria-hidden="true" strokeWidth={3.5} />
                      </span>
                    ) : null}
                    {label}
                  </>
                );
                // 共有を終えて戻れる間は、終えた「個人」の完了の印を戻る矢印に替えて押せるようにする。
                // 帯の幅を変えないよう、絵の大きさはそのままにし、操作名はホバーのヒントで出す。
                if (state === "done" && kind === "write" && restartWriting) {
                  return (
                    <li
                      key={key}
                      data-step-key={key}
                      data-state={state}
                      data-kind={kind}
                      className={styles.step}
                    >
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
                              className={styles.restartButton}
                              data-testid="phase-step-trail-restart"
                            >
                              <span aria-hidden="true" className={styles.mark}>
                                <Icon aria-hidden="true" strokeWidth={2} />
                              </span>
                              <span aria-hidden="true" className={styles.badge}>
                                <CornerUpLeft
                                  aria-hidden="true"
                                  strokeWidth={3.5}
                                />
                              </span>
                              <span className="sr-only">{name}</span>
                            </button>
                          </Hint>
                        )}
                      />
                    </li>
                  );
                }
                return (
                  <li
                    key={key}
                    data-step-key={key}
                    aria-current={state === "current" ? "step" : undefined}
                    data-state={state}
                    data-kind={kind}
                    className={styles.step}
                  >
                    {state === "current" && onOpenGuide ? (
                      <Hint label={t("guideTitle")}>
                        <button
                          ref={guideTriggerRef}
                          type="button"
                          aria-label={t("openGuide", { step: name })}
                          className={styles.stepButton}
                          data-testid="phase-step-trail-guide"
                          onClick={onOpenGuide}
                        >
                          {content}
                        </button>
                      </Hint>
                    ) : (
                      content
                    )}
                    {state === "current" && timeUp ? (
                      <span
                        role="img"
                        aria-label={t("nextAvailable", {
                          step: translate(
                            `nextLabels.${nextLabelKeyOf(phase, flowSteps)}`,
                          ),
                        })}
                        className={styles.nextArrow}
                      >
                        <ChevronRight aria-hidden="true" strokeWidth={3} />
                      </span>
                    ) : null}
                  </li>
                );
              })}
          </ol>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="center"
        // 中央の部品の中では、帯の下のたたむつまみ（高さ 16px）とその下の余白も覆わない。
        sideOffset={embedded ? 24 : 8}
        // 狭い幅でステップバーが隠れたら、浮いた中身も出さない。
        hideWhenDetached
        className={styles.flow}
      >
        <section aria-label={t("flowAria")} className={styles.flowBody}>
          <BoardFlowSteps phase={phase} />
        </section>
      </PopoverContent>
    </Popover>
  );
}
