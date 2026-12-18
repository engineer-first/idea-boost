"use client";
import type { CompletedScene } from "@/contracts/completed-rooms";
import { useOutcomeHistoryRequest } from "@/features/room";
import { CompletedHistory, type CompletedRoomGone } from "./completed-history";
import { OutcomeHistoryDialogFrame } from "./outcome-history-dialog-frame";

export type OutcomeHistoryDialogProps = {
  roomId: string;
  scenes: readonly CompletedScene[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 場面を読んだら成果そのものを見られなくなっていたとき。 */
  onUnavailable: (gone: CompletedRoomGone) => void;
};

/** 元の成果の検討の経緯（場面の小さな絵の帯）を全面に重ねて開く。 */
export function OutcomeHistoryDialog({
  roomId,
  scenes,
  open,
  onOpenChange,
  onUnavailable,
}: OutcomeHistoryDialogProps) {
  return (
    <OutcomeHistoryDialogFrame
      open={open && scenes.length > 0}
      onOpenChange={onOpenChange}
    >
      <CompletedHistory
        key={roomId}
        roomId={roomId}
        scenes={scenes}
        onUnavailable={onUnavailable}
      />
    </OutcomeHistoryDialogFrame>
  );
}

/**
 * 続きのキャンバスから頼まれた、元の成果の検討の経緯を全面に重ねて開く。
 * 中の部品は手を入れずに使う。盤面の外では何も出さない。
 */
export function OutcomeHistoryOverlay() {
  const request = useOutcomeHistoryRequest();
  if (!request) return null;
  return (
    <OutcomeHistoryDialog
      roomId={request.roomId}
      scenes={request.scenes}
      open={request.open}
      onOpenChange={request.onOpenChange}
      onUnavailable={() => request.onOpenChange(false)}
    />
  );
}
