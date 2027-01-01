import type { ReactNode, RefObject } from "react";
import type { NextPathKey } from "../logic/outcome-rim";
import type { useOutcomeBoardDialogs } from "../logic/use-outcome-board-dialogs";
import { OutcomeBreakDialog } from "../molecules/outcome-break-dialog";
import { OutcomeExportDialog } from "../molecules/outcome-export-dialog";
import { OutcomeToolsDialog } from "../molecules/outcome-tools-dialog";
import { OutcomeFollowThrough } from "./outcome-follow-through";
import { OutcomeHistoryRequestProvider } from "./outcome-history-request";
import { OutcomeReflection } from "./outcome-reflection";
import type { ContinuationOutcome } from "./use-continuation-outcome";

/** 成果の盤面に重ねる欄。どれを開いているかは useOutcomeBoardDialogs が持つ。 */
export function OutcomeBoardDialogs({
  dialogs,
  originRoomId,
  continuationOutcome: { outcome, steps, replaceSteps, completed },
  aiFeatures,
  connected,
  started,
  history,
  boardScrollerRef,
  onSelectPath,
}: {
  dialogs: ReturnType<typeof useOutcomeBoardDialogs>;
  originRoomId: string | null;
  continuationOutcome: ContinuationOutcome;
  aiFeatures: boolean;
  connected: boolean;
  /** もう始めている道。 */
  started: { mockup: boolean; prd: boolean };
  /** 検討の経緯の部品（成果の機能の部品をページが渡す）。 */
  history: ReactNode;
  boardScrollerRef: RefObject<HTMLDivElement | null>;
  onSelectPath: (key: NextPathKey) => void;
}) {
  const scenes = completed?.scenes;
  return (
    <>
      {outcome ? (
        <OutcomeExportDialog
          outcome={outcome}
          nextSteps={steps}
          open={dialogs.exportOpen}
          onOpenChange={dialogs.setExportOpen}
          // 「一区切り！」の 1 枚から開くとそのボタンは消えているので、盤面の同じ札へ戻す。
          returnFocusTo={() =>
            boardScrollerRef.current?.querySelector<HTMLElement>(
              '[data-next-path="take"]',
            ) ?? null
          }
        />
      ) : null}
      {/* 元の成果を読めた（見られる人だった）ときだけ。中身の読み書きの可否はサーバーが元の成果で確かめる。 */}
      {originRoomId && outcome ? (
        <OutcomeToolsDialog
          open={dialogs.toolsOpen}
          onOpenChange={dialogs.setToolsOpen}
        >
          <OutcomeFollowThrough
            key={`follow-through-${originRoomId}`}
            roomId={originRoomId}
            onStepsChange={replaceSteps}
            returned={dialogs.checkInReturned}
            open={dialogs.toolsOpen}
          />
          {aiFeatures ? (
            <OutcomeReflection
              key={`reflection-${originRoomId}`}
              roomId={originRoomId}
            />
          ) : null}
        </OutcomeToolsDialog>
      ) : null}
      {outcome ? (
        <OutcomeBreakDialog
          open={dialogs.breakVisible}
          idea={outcome.idea}
          started={started}
          disabled={!connected}
          onSelect={(key) => {
            dialogs.closeBreak();
            onSelectPath(key);
          }}
          onClose={dialogs.closeBreak}
        />
      ) : null}
      {history && originRoomId && scenes ? (
        <OutcomeHistoryRequestProvider
          value={{
            roomId: originRoomId,
            scenes,
            open: dialogs.historyOpen,
            onOpenChange: dialogs.setHistoryOpen,
          }}
        >
          {history}
        </OutcomeHistoryRequestProvider>
      ) : null}
    </>
  );
}
