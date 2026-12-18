"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { clearStoredLastRoom } from "@/lib/room-client/last-room-storage-cleanup";
import type { AccountDeletionResult } from "../logic/account-deletion-actions";
import { leaveToLanding } from "../logic/leave-to-landing";
import { AccountDeletionMenuItemView } from "../molecules/account-deletion-menu-item-view";

export type AccountDeletionMenuItemProps = {
  principal: string;
  deleteAction: (expectedPrincipal: string) => Promise<AccountDeletionResult>;
  onConfirmationClosed?: () => void;
  className?: string;
};

export function AccountDeletionMenuItem({
  principal,
  deleteAction,
  onConfirmationClosed,
  className,
}: AccountDeletionMenuItemProps) {
  const locale = useLocale();
  const t = useTranslations("app.menu");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // 成功してからページが移るまでの間も、押し直しや閉じる操作を受けない。
  const [leaving, setLeaving] = useState(false);
  return (
    <AccountDeletionMenuItemView
      className={className}
      confirming={confirming}
      pending={pending || leaving}
      error={error}
      onConfirmingChange={(open) => {
        setConfirming(open);
        setError(null);
        if (!open) onConfirmationClosed?.();
      }}
      onConfirm={() => {
        setError(null);
        startTransition(async () => {
          const result = await deleteAction(principal);
          if (!result.ok) {
            // 失敗の理由は日本語で届くため、英語の画面では種類ごとの決まった文に替える。
            setError(
              locale !== "en"
                ? result.error
                : result.reason === "principal-changed"
                  ? t("deleteAccountReload")
                  : t("deleteAccountFailed"),
            );
            return;
          }
          // 失敗したときは最後のルームの記録を残す。
          clearStoredLastRoom();
          setLeaving(true);
          leaveToLanding();
        });
      }}
    />
  );
}
