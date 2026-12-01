"use client";
import { Trash2 } from "lucide-react";
import { type ReactElement, useState } from "react";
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
  AlertDialogTrigger,
} from "@/components/ui/dialog";

export type DeleteRoomDialogProps = {
  roomLabel: string;
  deleting: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel?: () => void;
  defaultOpen?: boolean;
};

// 管理者がルームのデータをすぐに消す。取り消せないことを確かめてから消す。
export function DeleteRoomDialog({
  roomLabel,
  deleting,
  error,
  onConfirm,
  onCancel,
  defaultOpen = false,
}: DeleteRoomDialogProps): ReactElement {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (deleting) return;
        setOpen(next);
        if (!next) onCancel?.();
      }}
    >
      {/* Trigger から開くと、閉じたときにフォーカスがこのボタンへ戻る。 */}
      <AlertDialogTrigger asChild>
        <Button
          variant="outline"
          className="min-h-11 border-destructive/40 text-danger-text hover:bg-danger-soft"
        >
          <Trash2 aria-hidden />
          このルームのデータを削除
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>
            「{roomLabel}」のデータを削除しますか？
          </AlertDialogTitle>
          <AlertDialogDescription>
            決定した内容・共有付箋・進行記録・参加者の見返し・招待コードを、すぐに消します。進行中のルームなら参加者は切断されます。取り消せません。消したことは削除の記録に残ります。
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11" disabled={deleting}>
            やめる
          </AlertDialogCancel>
          <AlertDialogAction
            className="h-12 whitespace-normal bg-destructive text-white hover:bg-destructive/90"
            disabled={deleting}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
          >
            {deleting ? "削除しています…" : "削除する"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
