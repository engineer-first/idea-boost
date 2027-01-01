"use client";

import { Vote } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { isResultStep, type RoomPhase } from "@/contracts/phase";
import { AdoptNoteControl } from "./adopt-note-control";
import { type DecisionMode, DecisionModeTray } from "./decision-mode-tray";

// 決選投票に使う付箋を選んでいる間の操作。選んだ枚数と、始める・やめる。
export type RunoffPicking = {
  count: number;
  onStart: () => void;
  onCancel: () => void;
};

export type PhaseLoopControlsProps = {
  phase: RoomPhase;
  mode: DecisionMode;
  decisionContent: string | null;
  candidateCount: number;
  // 除外した付箋があるか。無ければ戻す案内を出さない（付箋が 1 枚も無いときの案内は盤面に出す）。
  hasExcludedNotes: boolean;
  disabled: boolean;
  selectionDisabled?: boolean;
  // 決選投票に使う付箋を選んでいる間だけ入る。
  runoffPicking: RunoffPicking | null;
  onModeChange: (mode: DecisionMode) => void;
  onClearDecision?: () => void;
};

// 決定のステップの下中央の操作。決まる前は、通常・決定・除外のはんこを手に取る台を置き、
// 決選投票の付箋を選ぶ間はその帯に替える。決まった後は確定の段を出す。
// 決選投票の入口は台と競り合わないよう、上の「次のステップへ」の隣に置く（room-board-header）。
export function PhaseLoopControls({
  phase,
  mode,
  decisionContent,
  candidateCount,
  hasExcludedNotes,
  disabled,
  selectionDisabled = false,
  runoffPicking,
  onModeChange,
  onClearDecision,
}: PhaseLoopControlsProps) {
  const t = useTranslations("app.boardPhaseLoop");
  if (phase.kind !== "step" || !isResultStep(phase)) return null;
  if (decisionContent !== null)
    return (
      <AdoptNoteControl
        phaseNumber={phase.phase}
        isSelecting={false}
        decisionContent={decisionContent}
        disabled={disabled || selectionDisabled}
        onStartSelection={() => onModeChange("decide")}
        onCancelSelection={() => onModeChange("normal")}
        onClearDecision={onClearDecision}
      />
    );
  if (runoffPicking !== null)
    return (
      <div
        className="pointer-events-auto flex min-h-14 max-w-full flex-wrap items-center justify-center gap-2 rounded-xl border-2 border-primary bg-background p-1.5 pl-4 shadow-tool"
        data-testid="runoff-picking-bar"
      >
        <p className="text-sm font-bold">{t("runoffGuide")}</p>
        <p
          aria-live="polite"
          className={`min-w-12 text-center text-sm font-bold tabular-nums ${runoffPicking.count < 2 ? "text-muted-foreground" : ""}`}
        >
          {t("runoffCount", { count: runoffPicking.count })}
        </p>
        <Button
          type="button"
          variant="secondary"
          className="h-11 px-3 text-sm"
          // 始めて予告が出ている間は、止めるのを予告の「まって！」だけにする（自分の画面だけ戻ると、ルームは進んでしまう）。
          disabled={disabled}
          onClick={runoffPicking.onCancel}
        >
          {t("runoffCancel")}
        </Button>
        <Button
          type="button"
          className="h-11 px-3 text-sm font-bold"
          disabled={disabled || runoffPicking.count < 2}
          onClick={runoffPicking.onStart}
        >
          <Vote aria-hidden="true" />
          {t("runoffStart")}
        </Button>
      </div>
    );
  return (
    <div className="flex max-w-full flex-col items-center gap-2">
      {candidateCount === 0 && hasExcludedNotes ? (
        <p
          role="status"
          className="rounded-lg border bg-background px-4 py-2 text-sm"
        >
          {t("noCandidates")}
        </p>
      ) : null}
      <DecisionModeTray
        mode={mode}
        onModeChange={onModeChange}
        disabled={disabled || selectionDisabled}
        decideDisabled={candidateCount === 0}
      />
    </div>
  );
}
