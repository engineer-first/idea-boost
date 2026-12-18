"use client";

import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { NextStep } from "@/contracts/outcome-follow-through";
import type { RoomOutcome } from "../logic/outcome-text";
import { useDialogReturnFocus } from "../logic/use-dialog-return-focus";
import { OutcomeExportActions } from "./outcome-export-actions";

export type OutcomeExportDialogProps = {
  outcome: RoomOutcome;
  nextSteps?: readonly NextStep[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 開いたボタンが消えているときの、閉じた後のフォーカスの戻し先。 */
  returnFocusTo?: () => HTMLElement | null;
};

/** 続きの盤面から、成果の画面と同じ保存・共有の道具を開く。 */
export function OutcomeExportDialog({
  outcome,
  nextSteps,
  open,
  onOpenChange,
  returnFocusTo,
}: OutcomeExportDialogProps) {
  const t = useTranslations("app.roomOutcome");
  const returnFocus = useDialogReturnFocus(returnFocusTo);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="max-w-sm"
        {...returnFocus}
      >
        <DialogHeader>
          <DialogTitle className="text-lg font-bold">{t("save")}</DialogTitle>
        </DialogHeader>
        <OutcomeExportActions
          outcome={outcome}
          nextSteps={nextSteps}
          layout="column"
        />
      </DialogContent>
    </Dialog>
  );
}
