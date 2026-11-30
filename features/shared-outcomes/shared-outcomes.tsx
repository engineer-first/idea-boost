"use client";
import { useState } from "react";
import { SharedOutcomesView } from "./shared-outcomes-view";
import { useSharedOutcomes } from "./use-shared-outcomes";

export type SharedOutcomesProps = {
  // 管理者資格（shared_outcomes:manage_access）があり、ルームのデータを消せる。
  canDelete?: boolean;
  // 環境の保存日数（OUTCOME_RETENTION_DAYS）。
  retentionDays?: number;
};

export function SharedOutcomes({
  canDelete = false,
  retentionDays,
}: SharedOutcomesProps = {}) {
  const state = useSharedOutcomes();
  const [copyMessage, setCopyMessage] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteMessage, setDeleteMessage] = useState<string | null>(null);
  async function copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyMessage(
        "リンクをコピーしました。閲覧にはログインと権限が必要です。",
      );
    } catch {
      setCopyMessage(
        "コピーできませんでした。アドレスバーのURLをコピーしてください。",
      );
    }
  }
  async function deleteRoom(roomId: string): Promise<void> {
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/admin/rooms/${roomId}/data`, {
        method: "DELETE",
        cache: "no-store",
      });
      if (!response.ok) {
        setDeleteError(
          response.status === 403
            ? "ルームのデータを消す権限がありません。"
            : "削除できませんでした。時間をおいて再試行してください。",
        );
        return;
      }
      setDeleteMessage("ルームのデータを削除しました。");
      state.onBack();
    } catch {
      setDeleteError(
        "削除できませんでした。接続を確認して再試行してください。",
      );
    } finally {
      setDeleting(false);
    }
  }
  return (
    <SharedOutcomesView
      {...state}
      copyMessage={copyMessage}
      onCopyLink={() => void copyLink()}
      retentionDays={retentionDays}
      deletion={
        canDelete
          ? {
              deleting,
              error: deleteError,
              onDelete: (roomId) => void deleteRoom(roomId),
              onCancel: () => setDeleteError(null),
            }
          : undefined
      }
      deleteMessage={deleteMessage}
      onOpen={(id) => {
        setDeleteMessage(null);
        state.onOpen(id);
      }}
    />
  );
}
