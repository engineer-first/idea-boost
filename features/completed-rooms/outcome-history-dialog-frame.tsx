"use client";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useDialogReturnFocus } from "@/features/room";

export type OutcomeHistoryDialogFrameProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
};

/**
 * 検討の経緯を全面に重ねて開く枠。
 * 盤面を大きく見せるため、画面いっぱいに開く。スクロールバーの出入りで盤面の幅を変えないよう、その幅を空けておく。
 */
export function OutcomeHistoryDialogFrame({
  open,
  onOpenChange,
  children,
}: OutcomeHistoryDialogFrameProps) {
  const t = useTranslations("app.completedRoomDetail");
  const returnFocus = useDialogReturnFocus();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <DialogContent
          className="inset-0 flex w-auto max-w-none translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none border-0 p-3 [scrollbar-gutter:stable]"
          {...returnFocus}
        >
          <DialogTitle className="sr-only">{t("historyToggle")}</DialogTitle>
          {children}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
