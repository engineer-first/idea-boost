"use client";

import { useState, useTransition } from "react";
import { clearStoredLastRoom } from "@/lib/room-client/last-room-storage-cleanup";
import type { AccountDeletionResult } from "../logic/account-deletion-actions";
import { AccountDeletionMenuItemView } from "../molecules/account-deletion-menu-item-view";

export type AccountDeletionMenuItemProps = {
  principal: string;
  deleteAction: (
    expectedPrincipal: string,
  ) => Promise<AccountDeletionResult | undefined>;
  onConfirmationClosed?: () => void;
  className?: string;
};

export function AccountDeletionMenuItem({
  principal,
  deleteAction,
  onConfirmationClosed,
  className,
}: AccountDeletionMenuItemProps) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <AccountDeletionMenuItemView
      className={className}
      confirming={confirming}
      pending={pending}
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
          if (result && !result.ok) {
            setError(result.error);
            return;
          }
          // 成功するとログインを消して LP へ移る。失敗したときは最後のルームの記録を残す。
          clearStoredLastRoom();
        });
      }}
    />
  );
}
