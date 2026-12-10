"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

export type PrdCardDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 成果の PRD の欄（OutcomePrdView）。 */
  children: ReactNode;
};

/**
 * 続きのキャンバスの PRD の札を大きく開く（ADR 0052）。盤面の拡大率によらず読める大きさで書ける。
 * スマホ縦は画面いっぱいに開く。
 */
export function PrdCardDialog({
  open,
  onOpenChange,
  children,
}: PrdCardDialogProps) {
  const t = useTranslations("app.prdCard");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] max-w-4xl overflow-y-auto max-[639px]:h-dvh max-[639px]:max-h-dvh max-[639px]:max-w-none max-[639px]:rounded-none max-[639px]:p-4"
        data-testid="prd-card-dialog"
      >
        <DialogTitle className="sr-only">{t("title")}</DialogTitle>
        <DialogDescription className="sr-only">{t("lead")}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}
