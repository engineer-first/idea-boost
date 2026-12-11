"use client";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useOutcomeHistoryRequest } from "@/features/room";
import { CompletedHistory } from "./completed-history";

/**
 * 続きのキャンバスから頼まれた、元の成果の検討の経緯（場面の小さな絵の帯）を全面に重ねて開く。
 * 中の部品は成果の画面と同じものを使い、手を入れない。盤面の外では何も出さない。
 * 盤面を大きく見せるため、画面いっぱいに開く。スクロールバーの出入りで盤面の幅を変えないよう、その幅を空けておく。
 */
export function OutcomeHistoryOverlay() {
  const t = useTranslations("app.completedRoomDetail");
  const request = useOutcomeHistoryRequest();
  const open = Boolean(request?.open && request.scenes.length > 0);
  return (
    <Dialog open={open} onOpenChange={(next) => request?.onOpenChange(next)}>
      {request && open ? (
        <DialogContent className="inset-0 flex w-auto max-w-none translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none border-0 p-3 [scrollbar-gutter:stable]">
          <DialogTitle className="sr-only">{t("historyToggle")}</DialogTitle>
          <CompletedHistory
            key={request.roomId}
            roomId={request.roomId}
            scenes={request.scenes}
            onUnavailable={() => request.onOpenChange(false)}
          />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
