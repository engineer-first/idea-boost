import { isVotingStep } from "@/contracts/phase";
import type { AdvanceNotice, TimerState } from "@/contracts/room-protocol";
import {
  type AdvanceFromPhase,
  advanceNoticeStopOf,
} from "../logic/advance-notice";
import type { Member } from "../logic/room-reducer";
import {
  AdvanceNoticeBand,
  type AdvanceNoticeStop,
} from "./advance-notice-band";

export type AdvanceNoticeOverlayProps = {
  notice: AdvanceNotice;
  phase: AdvanceFromPhase;
  members: readonly Member[];
  currentUserId: string;
  /** つながっている人の数。届く前は undefined。 */
  connectedCount: number | undefined;
  timer: TimerState;
  serverOffsetMs: number;
  durationMs?: number;
  isDisconnected: boolean;
  onHold?: () => void;
  onExtend: () => void;
};

/**
 * 次のステップへの予告を、盤面を薄暗くした上に出す。
 * 誰が・何で進めるのかと、止めるボタンを「まって！」「＋1分」のどちらにするかを決める。
 */
export function AdvanceNoticeOverlay({
  notice,
  phase,
  members,
  currentUserId,
  connectedCount,
  timer,
  serverOffsetMs,
  durationMs,
  isDisconnected,
  onHold,
  onExtend,
}: AdvanceNoticeOverlayProps) {
  const cause =
    notice.trigger === "member"
      ? notice.initiatorUserId === currentUserId
        ? "self"
        : "member"
      : notice.trigger;
  // 接続中が 1 人の投票のステップは、1 票で進める（ADR 0037 の 1 人の例外）。
  const soloVoting = isVotingStep(phase) && connectedCount === 1;
  const stopKind = advanceNoticeStopOf({
    trigger: notice.trigger,
    timerEnded: timer.status === "ended",
    extensionUsed: timer.status === "ended" && timer.extensionUsed === true,
    soloVoting,
  });
  const stop: AdvanceNoticeStop | null =
    stopKind === "extend"
      ? { kind: "extend", onStop: onExtend, disabled: isDisconnected }
      : stopKind === "hold"
        ? {
            kind: "hold",
            onStop: () => onHold?.(),
            disabled: isDisconnected || !onHold,
          }
        : null;
  return (
    // 後ろの盤面は薄暗くするが、予告の間も操作できるよう、暗い面は操作を受け取らない。
    <div
      className="pointer-events-none absolute inset-0 z-[45] flex items-center bg-foreground/15"
      data-testid="advance-notice-overlay"
    >
      <div className="pointer-events-auto w-full">
        <AdvanceNoticeBand
          key={notice.noticeId}
          cause={cause}
          initiatorName={
            members.find((member) => member.userId === notice.initiatorUserId)
              ?.name
          }
          phase={phase}
          runoff={notice.runoff === true}
          completes={notice.completes === true}
          endsAt={notice.endsAt}
          serverOffsetMs={serverOffsetMs}
          soloVoting={soloVoting}
          durationMs={durationMs}
          stop={stop}
        />
      </div>
    </div>
  );
}
