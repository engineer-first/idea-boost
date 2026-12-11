"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type OutcomeToolsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 成果の画面と同じ、次の一歩と調査の道具。 */
  children: ReactNode;
};

/** 続きの盤面から、成果の画面の「次の一歩と検証の道具」を同じ部品のまま開く。 */
export function OutcomeToolsDialog({
  open,
  onOpenChange,
  children,
}: OutcomeToolsDialogProps) {
  const t = useTranslations("app.roomOutcome");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="text-lg font-bold">{t("tools")}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
