"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { VOTING_STEP_BY_PHASE } from "@/contracts/phase";
import type { NoteColor } from "@/contracts/room-protocol";
import { type DotVotePhase, DotVoteSticker } from "@/features/dot-vote";
import type { AdoptionPhaseNumber } from "./adopt-note-control";
import { BoardSheet, BoardSheetNote } from "./board-sheet";
import { isSkippedStep, useBoardSkippedSteps } from "./skipped-steps-context";

export type DecideNoteSheetProps = {
  phaseNumber: AdoptionPhaseNumber;
  votePhase: DotVotePhase;
  note: {
    color: NoteColor;
    content: string;
    subjectiveCount: number;
    objectiveCount: number;
  };
  disabled: boolean;
  onDecide: () => void;
  onClose: () => void;
};

// スマホ縦の決定ステップで、タップした候補の本文と票数を読んでから決める（G1）。
// 決める確認はこのシートの中で済ませ、画面中央のダイアログは重ねない。
export function DecideNoteSheet({
  phaseNumber,
  votePhase,
  note,
  disabled,
  onDecide,
  onClose,
}: DecideNoteSheetProps) {
  const t = useTranslations("app.boardAdopt");
  const canvas = useTranslations("app.boardCanvas");
  // 開始待ちで投票を外したフェーズでは、票の数（0票）を出さない。
  const votingSkipped = isSkippedStep(
    useBoardSkippedSteps(),
    phaseNumber,
    VOTING_STEP_BY_PHASE[phaseNumber],
  );
  const targetLabel = t(
    phaseNumber === 1
      ? "targetNote"
      : phaseNumber === 2
        ? "targetQuestion"
        : "targetIdea",
  );
  return (
    <BoardSheet
      label={t("sheetLabel", { target: targetLabel })}
      testId="decide-note-sheet"
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        <BoardSheetNote
          color={note.color}
          content={note.content}
          placeholder={canvas("noContent")}
        />
        {votingSkipped ? null : (
          <div
            data-testid="decide-note-sheet-votes"
            className="flex items-center gap-2"
          >
            <DotVoteSticker
              kind="subjective"
              count={note.subjectiveCount}
              state="result"
              phase={votePhase}
            />
            <DotVoteSticker
              kind="objective"
              count={note.objectiveCount}
              state="result"
              phase={votePhase}
            />
          </div>
        )}
      </div>
      <Button
        type="button"
        // アイコンはシートの閉じると同じ 20px にそろえる。
        className="mt-3 h-12 w-full text-base [&_svg:not([class*='size-'])]:size-5"
        disabled={disabled}
        onClick={onDecide}
      >
        <Check aria-hidden="true" />
        {t("decide")}
      </Button>
    </BoardSheet>
  );
}
