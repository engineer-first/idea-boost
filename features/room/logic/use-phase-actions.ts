import { useCallback, useState } from "react";
import type { ClientMessage } from "@/contracts/room-protocol";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import type { RoomScreenConnectionStatus } from "./connection-status";
import { roomStepKindOf } from "./room-analytics";
import type { useRoomState } from "./use-room-state";

type PhaseState = Pick<
  ReturnType<typeof useRoomState>,
  | "phase"
  | "phaseRevision"
  | "rollbackTarget"
  | "outcomePublished"
  | "advanceNotice"
>;

/**
 * ステップを進める・戻す・書き直す・決選投票に回す・予告を止める。どれも送るだけで、進むかはサーバーが決める。
 * 進む・戻る操作は返事を待つ間 pending にし、重ねて送らない。
 */
export function usePhaseActions({
  state: {
    phase,
    phaseRevision,
    rollbackTarget,
    outcomePublished,
    advanceNotice: { notice },
  },
  currentUserId,
  connectionStatus,
  isLeaving,
  pending,
  setPending,
  isMemberRemovalPending,
  send,
}: {
  state: PhaseState;
  currentUserId: string;
  connectionStatus: RoomScreenConnectionStatus;
  isLeaving: boolean;
  /** 進む・戻る操作の返事を待っている。 */
  pending: boolean;
  setPending: (pending: boolean) => void;
  isMemberRemovalPending: () => boolean;
  send: (message: ClientMessage) => unknown;
}) {
  const isOpen = connectionStatus === "open";
  const next = useCallback(() => {
    if (!isOpen || isMemberRemovalPending() || pending) return;
    setPending(true);
    const sent = send({
      type: "phase:next",
      expectedPhase: phase,
      expectedRevision: phaseRevision,
    });
    if (sent === false) setPending(false);
  }, [
    isOpen,
    isMemberRemovalPending,
    pending,
    setPending,
    send,
    phase,
    phaseRevision,
  ]);
  const rollback = useCallback(() => {
    if (
      !rollbackTarget ||
      outcomePublished ||
      !isOpen ||
      isMemberRemovalPending() ||
      pending ||
      isLeaving
    )
      return;
    setPending(true);
    const sent = send({
      type: "phase:rollback",
      expectedPhase: phase,
      expectedRevision: phaseRevision,
    });
    if (sent === false) setPending(false);
  }, [
    rollbackTarget,
    outcomePublished,
    isOpen,
    isMemberRemovalPending,
    pending,
    setPending,
    isLeaving,
    send,
    phase,
    phaseRevision,
  ]);
  const restartWriting = () => {
    if (isMemberRemovalPending() || pending) return;
    setPending(true);
    const sent = send({
      type: "phase:restart-writing",
      expectedPhase: phase,
      expectedRevision: phaseRevision,
    });
    if (sent === false) setPending(false);
  };
  // 決選投票は予告の帯を通ってから戻る。予告が届くまで、入口と始めるボタンを押せなくする。
  const runoff = useCallback(
    (candidateNoteIds: string[]) => {
      if (isMemberRemovalPending() || pending) return;
      setPending(true);
      const sent = send({
        type: "phase:runoff",
        expectedPhase: phase,
        expectedRevision: phaseRevision,
        candidateNoteIds,
      });
      if (sent === false) setPending(false);
    },
    [isMemberRemovalPending, pending, setPending, send, phase, phaseRevision],
  );

  // 自分が「まって！」で止めた工程。準備ができたら自分で押すよう、次へを光らせる。
  // 誰が止めたかはサーバーが配らないので、自分で止めたことは手元で覚える。
  const [heldPhaseRevision, setHeldPhaseRevision] = useState<number | null>(
    null,
  );
  const hold = useCallback(() => {
    if (!isOpen || !notice) return;
    const sent = send({ type: "phase:hold", noticeId: notice.noticeId });
    if (sent === false) return;
    // 「まって！」が押された回数を、今のステップの種類だけで数える。
    void captureAnalyticsEvent("advance_notice_held", {
      kind: roomStepKindOf(phase),
    });
    if (notice.initiatorUserId !== currentUserId)
      setHeldPhaseRevision(notice.phaseRevision);
  }, [isOpen, notice, currentUserId, phase, send]);

  return {
    next,
    rollback,
    restartWriting,
    runoff,
    hold,
    /** ほかの人の予告を自分が止めた後の、同じステップにいる。 */
    heldByMe: heldPhaseRevision === phaseRevision,
  };
}
