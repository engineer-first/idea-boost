"use client";

import { useTranslations } from "next-intl";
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

export type GuestIdentityRemovalDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

export function GuestIdentityRemovalDialog({
  open,
  onOpenChange,
  onConfirm,
}: GuestIdentityRemovalDialogProps) {
  const t = useTranslations("app.menu");
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      {/* ボードのルームメニュー（z-70）より前面で説明と操作を守る。 */}
      <AlertDialogContent
        overlayClassName="z-[80]"
        className="z-[80] max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto"
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{t("guestSignOutTitle")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("guestSignOutDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">
            {t("guestSignOutCancel")}
          </AlertDialogCancel>
          <AlertDialogAction className="min-h-11" onClick={onConfirm}>
            {t("guestSignOut")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
