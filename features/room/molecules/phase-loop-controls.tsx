"use client";

import { CornerUpLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  isResultStep,
  type RoomPhase,
  VOTING_STEP_BY_PHASE,
} from "@/contracts/phase";
import { AdoptNoteControl } from "./adopt-note-control";
import { isSkippedStep, useBoardSkippedSteps } from "./skipped-steps-context";

export type PhaseLoopControlsProps = {
  phase: RoomPhase;
  isSelecting: boolean;
  decisionContent: string | null;
  candidateCount: number;
  disabled: boolean;
  selectionDisabled?: boolean;
  onRevote: () => void;
  onStartSelection: () => void;
  onCancelSelection: () => void;
  onClearDecision?: () => void;
};

export function PhaseLoopControls({
  phase,
  isSelecting,
  decisionContent,
  candidateCount,
  disabled,
  selectionDisabled = false,
  onRevote,
  onStartSelection,
  onCancelSelection,
  onClearDecision,
}: PhaseLoopControlsProps) {
  const t = useTranslations("app.boardPhaseLoop");
  const [revoteOpen, setRevoteOpen] = useState(false);
  const skippedSteps = useBoardSkippedSteps();
  if (phase.kind !== "step" || !isResultStep(phase)) return null;
  // 開始待ちで投票を外したフェーズには、やり直す投票がない。
  const votingSkipped = isSkippedStep(
    skippedSteps,
    phase.phase,
    VOTING_STEP_BY_PHASE[phase.phase],
  );
  const revoteControl = votingSkipped ? null : (
    <AlertDialog open={revoteOpen} onOpenChange={setRevoteOpen}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-11 px-3 text-sm"
          disabled={disabled || candidateCount === 0}
        >
          {/* 戻る操作は「個人に戻って書き足す」と同じ矢印で、戻る向きだと分かるようにする。 */}
          <CornerUpLeft aria-hidden="true" />
          {t("revote")}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent aria-describedby="revote-description">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("confirmTitle", { count: candidateCount })}
          </AlertDialogTitle>
          <AlertDialogDescription id="revote-description">
            {t("notesRemain")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={disabled || candidateCount === 0}
            onClick={onRevote}
          >
            {t("confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  // 確定済みと選択中は、それぞれ自分の段を持つので外枠で包まない。
  // 決定ステップは最初から選択中なので、選択中の段にも再投票を並べる。
  if (decisionContent !== null || isSelecting)
    return (
      <AdoptNoteControl
        phaseNumber={phase.phase}
        canSelect
        isSelecting={isSelecting}
        decisionContent={decisionContent}
        disabled={disabled || selectionDisabled}
        onStartSelection={onStartSelection}
        onCancelSelection={onCancelSelection}
        onClearDecision={onClearDecision}
        selectingActions={revoteControl}
      />
    );
  return (
    <div className="flex max-w-full flex-col items-center gap-2">
      {candidateCount === 0 ? (
        <p
          role="status"
          className="rounded-lg border bg-background px-4 py-2 text-sm"
        >
          {t("noCandidates")}
        </p>
      ) : null}
      {/* 上部の操作欄（board HUD）と同じ高さ・角丸・影・ボタンの高さにそろえる。 */}
      <div className="pointer-events-auto flex min-h-14 max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border border-border bg-background p-1.5 shadow-tool">
        {revoteControl}
        <AdoptNoteControl
          phaseNumber={phase.phase}
          canSelect
          isSelecting={false}
          decisionContent={null}
          disabled={disabled || selectionDisabled || candidateCount === 0}
          onStartSelection={onStartSelection}
          onCancelSelection={onCancelSelection}
        />
      </div>
    </div>
  );
}
