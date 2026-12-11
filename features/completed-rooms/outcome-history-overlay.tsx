"use client";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { CompletedScene } from "@/contracts/completed-rooms";
import { useOutcomeHistoryRequest } from "@/features/room";
import { CompletedHistory, type CompletedRoomGone } from "./completed-history";

export type OutcomeHistoryDialogProps = {
  roomId: string;
  scenes: readonly CompletedScene[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 場面を読んだら成果そのものを見られなくなっていたとき。 */
  onUnavailable: (gone: CompletedRoomGone) => void;
};

/**
 * 元の成果の検討の経緯（場面の小さな絵の帯）を全面に重ねて開く。
 * 盤面を大きく見せるため、画面いっぱいに開く。スクロールバーの出入りで盤面の幅を変えないよう、その幅を空けておく。
 */
export function OutcomeHistoryDialog({
  roomId,
  scenes,
  open,
  onOpenChange,
  onUnavailable,
}: OutcomeHistoryDialogProps) {
  const t = useTranslations("app.completedRoomDetail");
  const shown = open && scenes.length > 0;
  return (
    <Dialog open={shown} onOpenChange={onOpenChange}>
      {shown ? (
        <DialogContent className="inset-0 flex w-auto max-w-none translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none border-0 p-3 [scrollbar-gutter:stable]">
          <DialogTitle className="sr-only">{t("historyToggle")}</DialogTitle>
          <CompletedHistory
            key={roomId}
            roomId={roomId}
            scenes={scenes}
            onUnavailable={onUnavailable}
          />
        </DialogContent>
      ) : null}
    </Dialog>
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
