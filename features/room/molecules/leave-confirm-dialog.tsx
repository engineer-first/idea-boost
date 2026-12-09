"use client";

import { useTranslations } from "next-intl";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/dialog";

export type LeaveConfirmMode = "leave";

export type LeaveConfirmDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isLeaving: boolean;
  mode?: LeaveConfirmMode;
  onClosed?: () => void;
  // 退出できなかった理由。押したダイアログの中に出し、閉じたら消す。
  failure?: { message: string; onDismiss: () => void } | null;
};

export function LeaveConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  isLeaving,
  onClosed,
  failure,
}: LeaveConfirmDialogProps) {
  const t = useTranslations("app.boardLeave");

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (isLeaving) return;
        if (!nextOpen) failure?.onDismiss();
        onOpenChange(nextOpen);
      }}
    >
      <AlertDialogContent
        aria-describedby={undefined}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto"
        // 閉じる途中のルームメニューが上の層に残ると、Radix は Esc をそちらへ渡し、
        // 確認は2回目の Esc まで残る。確認の中で押された Esc はここでも閉じる。
        onKeyDown={(event) => {
          if (event.key !== "Escape" || isLeaving) return;
          failure?.onDismiss();
          onOpenChange(false);
        }}
        onCloseAutoFocus={(event) => {
          if (onClosed) {
            event.preventDefault();
            onClosed();
          }
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{t("title")}</AlertDialogTitle>
        </AlertDialogHeader>
        {failure ? (
          <p role="alert" className="text-base text-danger-text">
            {failure.message}
          </p>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11" disabled={isLeaving}>
            {t("cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
            className="h-12 whitespace-normal"
            disabled={isLeaving}
            data-testid="leave-confirm-action"
          >
            {isLeaving ? t("confirming") : t("confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
