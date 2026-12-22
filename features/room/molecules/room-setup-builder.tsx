"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { defaultFlowSteps, type FlowSteps } from "@/contracts/flow-steps";
import type { RoomSetup } from "@/contracts/room-setup";
import type { SkippableStepKey } from "@/contracts/skipped-steps";
import type { StepMinutesMap } from "@/contracts/step-minutes";
import { fitStepMinutes } from "../logic/fit-step-minutes";
import {
  flowStepsAfterStartPhaseChange,
  isPresetOrder,
  skippedStepsOf,
} from "../logic/flow-step-order";
import { FLOW_SAMPLE_SLOT_ID } from "./flow-sample-slot";
import { LobbyFlowGuide } from "./lobby-flow-guide";
import styles from "./room-setup-builder.module.css";

// 「全体を ◯ 分に合わせる」で選べる合計。1 回の授業・会議に収まる長さを並べる。
const FIT_TARGETS = [60, 45, 30, 15] as const;

export type RoomSetupBuilderProps = {
  // 作成のフォームに載せる名前。設定一式を JSON でこの名前で送る。
  name: string;
  initial: RoomSetup;
  className?: string;
  // 組み立ての欄の下に置くもの（名前をつけて残す欄など）。今の設定一式を渡す。
  footer?: (setup: RoomSetup) => ReactNode;
};

// ホームの「自分でカスタム」で、作る前に流れを組み立てる。開始待ちと同じ部品・同じ範囲で組み、
// 作った本人の開始待ちでまとめて当てる。作った後も開始待ちで 1 つずつ変えられる。
export function RoomSetupBuilder({
  name,
  initial,
  className,
  footer,
}: RoomSetupBuilderProps) {
  const t = useTranslations("app.homeFlow.fit");
  const [setup, setSetup] = useState(initial);
  // 「全体の時間を合わせる」の比率の元。札を続けて押しても丸めの誤差をためないよう、最初に押す前の
  // 時間を覚えておき、手で時間を変えたら取り直す。
  const [fitBase, setFitBase] = useState<StepMinutesMap | null>(null);
  const fit = (target: number) => {
    const base = fitBase ?? setup.stepMinutes;
    setFitBase(base);
    update({
      stepMinutes: fitStepMinutes({ ...setup, stepMinutes: base }, target),
    });
  };
  const update = (change: Partial<RoomSetup>) =>
    setSetup((current) => ({ ...current, ...change }));
  const toggleSkip = (step: SkippableStepKey) =>
    setSetup((current) => ({
      ...current,
      skippedSteps: current.skippedSteps.includes(step)
        ? current.skippedSteps.filter((key) => key !== step)
        : [...current.skippedSteps, step],
    }));
  // 並べ替えた並び（ADR 0045）。プリセットの順に戻ったら並びは持たず、外したステップだけにする。
  // 外したステップも並びから取り直し、時間の合計や見本と食い違わないようにする。
  const arrange = (steps: FlowSteps) =>
    setSetup((current) => ({
      ...current,
      skippedSteps: skippedStepsOf(
        steps,
        current.startPhase,
        current.skippedSteps,
      ),
      steps: isPresetOrder(steps, current.startPhase) ? undefined : steps,
    }));
  return (
    <>
      <input type="hidden" name={name} value={JSON.stringify(setup)} />
      <LobbyFlowGuide
        className={className}
        showHowTo={false}
        // 開始待ちと同じ「長さが時間」の行で見せ、作った後も同じ物に見えるようにする。
        layout="timeline"
        embedded
        sampleSlotId={FLOW_SAMPLE_SLOT_ID}
        boardSample
        boardMode={setup.boardMode}
        onBoardModeChange={(boardMode) => update({ boardMode })}
        startPhase={setup.startPhase}
        // 始めるフェーズを変えると、並べ替えをやめる（ルームの開始待ちと同じ）。課題のグループ化を
        // 外していない流れは、問いのグループ化を持つ並びに戻す。
        onStartPhaseChange={(startPhase) =>
          setSetup((current) => ({
            ...current,
            startPhase,
            steps:
              flowStepsAfterStartPhaseChange(
                current.skippedSteps,
                startPhase,
              ) ?? undefined,
          }))
        }
        skippedSteps={setup.skippedSteps}
        onSkipToggle={toggleSkip}
        flowSteps={
          setup.steps ?? defaultFlowSteps(setup.skippedSteps, setup.startPhase)
        }
        onArrange={arrange}
        stepMinutes={setup.stepMinutes}
        onStepMinutesChange={(step, minutes) => {
          setFitBase(null);
          setSetup((current) => ({
            ...current,
            stepMinutes: { ...current.stepMinutes, [step]: minutes },
          }));
        }}
        ideaMapSettings={setup.ideaMapSettings}
        onIdeaMapSettingsChange={(ideaMapSettings) =>
          update({ ideaMapSettings })
        }
        totalAction={
          <fieldset className={styles.fit}>
            <legend className={styles.fitLegend}>{t("legend")}</legend>
            <div className={styles.fitOptions}>
              {FIT_TARGETS.map((target) => (
                <button
                  key={target}
                  type="button"
                  className={styles.fitOption}
                  onClick={() => fit(target)}
                >
                  {t("minutes", { minutes: target })}
                </button>
              ))}
            </div>
            <p className={styles.fitHint}>{t("hint")}</p>
          </fieldset>
        }
        noteStyle={setup.noteStyle}
        onNoteStyleChange={(noteStyle) => update({ noteStyle })}
      />
      {footer?.(setup)}
    </>
  );
}
