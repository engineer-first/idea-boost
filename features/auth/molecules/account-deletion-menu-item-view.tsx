"use client";

import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export type AccountDeletionMenuItemViewProps = {
  confirming: boolean;
  pending: boolean;
  error: string | null;
  onConfirmingChange: (open: boolean) => void;
  onConfirm: () => void;
  className?: string;
};

/** メニューの「アカウントを削除」と、押した後の確認。削除の処理は container が持つ。 */
export function AccountDeletionMenuItemView({
  confirming,
  pending,
  error,
  onConfirmingChange,
  onConfirm,
  className,
}: AccountDeletionMenuItemViewProps) {
  const t = useTranslations("app.menu");
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className={cn(
          "text-danger-text hover:bg-danger-soft hover:text-danger-text",
          className,
        )}
        onClick={() => onConfirmingChange(true)}
      >
        <Trash2 className="size-4" aria-hidden="true" />
        {t("deleteAccount")}
      </Button>
      <AlertDialog
        open={confirming}
        onOpenChange={(open) => {
          if (!pending) onConfirmingChange(open);
        }}
      >
        <AlertDialogContent className="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteAccountTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("deleteAccountDescription")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className="break-all text-sm text-danger-text">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11" disabled={pending}>
              {t("deleteAccountCancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 bg-destructive text-white hover:bg-destructive/90"
              disabled={pending}
              onClick={(event) => {
                // 削除の結果が届くまで確認を閉じない（失敗したら理由をここに出す）。
                // 待つ間も文言は変えず、押せなくするだけにする（DESIGN.md）。
                event.preventDefault();
                onConfirm();
              }}
            >
              {t("deleteAccountConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
