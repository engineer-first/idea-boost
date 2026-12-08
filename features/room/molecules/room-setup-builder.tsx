"use client";

import { useState } from "react";
import type { RoomSetup } from "@/contracts/room-setup";
import type { SkippableStepKey } from "@/contracts/skipped-steps";
import { LobbyFlowGuide } from "./lobby-flow-guide";

export type RoomSetupBuilderProps = {
  // 作成のフォームに載せる名前。設定一式を JSON でこの名前で送る。
  name: string;
  initial: RoomSetup;
  className?: string;
};

// ホームの「自分でカスタム」で、作る前に流れを組み立てる。開始待ちと同じ部品・同じ範囲で組み、
// 作った本人の開始待ちでまとめて当てる。作った後も開始待ちで 1 つずつ変えられる。
export function RoomSetupBuilder({
  name,
  initial,
  className,
}: RoomSetupBuilderProps) {
  const [setup, setSetup] = useState(initial);
  const update = (change: Partial<RoomSetup>) =>
    setSetup((current) => ({ ...current, ...change }));
  const toggleSkip = (step: SkippableStepKey) =>
    setSetup((current) => ({
      ...current,
      skippedSteps: current.skippedSteps.includes(step)
        ? current.skippedSteps.filter((key) => key !== step)
        : [...current.skippedSteps, step],
    }));
  return (
    <>
      <input type="hidden" name={name} value={JSON.stringify(setup)} />
      <LobbyFlowGuide
        className={className}
        showHowTo={false}
        boardMode={setup.boardMode}
        onBoardModeChange={(boardMode) => update({ boardMode })}
        startPhase={setup.startPhase}
        onStartPhaseChange={(startPhase) => update({ startPhase })}
        skippedSteps={setup.skippedSteps}
        onSkipToggle={toggleSkip}
        stepMinutes={setup.stepMinutes}
        onStepMinutesChange={(step, minutes) =>
          setSetup((current) => ({
            ...current,
            stepMinutes: { ...current.stepMinutes, [step]: minutes },
          }))
        }
        ideaMapSettings={setup.ideaMapSettings}
        onIdeaMapSettingsChange={(ideaMapSettings) =>
          update({ ideaMapSettings })
        }
        boardFeatures={setup.boardFeatures}
        onBoardFeaturesChange={(boardFeatures) => update({ boardFeatures })}
        noteStyle={setup.noteStyle}
        onNoteStyleChange={(noteStyle) => update({ noteStyle })}
      />
    </>
  );
}
