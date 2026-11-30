"use client";

import { useState, useTransition } from "react";
import { clearStoredLastRoom } from "@/lib/room-client/last-room-storage-cleanup";
import type { AccountDeletionResult } from "../logic/account-deletion-actions";
import { AccountDeletionView } from "../molecules/account-deletion-view";

export type AccountDeletionProps = {
  principal: string;
  sessionKind: "guest" | "account";
  deleteAction: (expectedPrincipal: string) => Promise<AccountDeletionResult>;
};

export function AccountDeletion({
  principal,
  sessionKind,
  deleteAction,
}: AccountDeletionProps) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <AccountDeletionView
      sessionKind={sessionKind}
      confirming={confirming}
      pending={pending}
      error={error}
      deleted={deleted}
      onConfirmingChange={setConfirming}
      onConfirm={() => {
        setConfirming(false);
        setError(null);
        startTransition(async () => {
          const result = await deleteAction(principal);
          if (result.ok) {
            clearStoredLastRoom();
            setDeleted(true);
          } else setError(result.error);
        });
      }}
    />
  );
}
