"use client";

// 招待コード参加の確認 Dialog の表示部。props in / callback out に徹し、
// Server Action・router・toast には触れない（Storybook に単体で載る）。
// 配線（joinRoom・遷移・open/pending 管理）は containers/invite-code-dialog。
import { useTranslations } from "next-intl";
import { useRef } from "react";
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

export type InviteCodeDialogViewProps = {
  inviteCode: string;
  hostName: string;
  // 入る先を確かめるためのテーマ。未設定（null・空白）なら招待コードを出す。
  roomName?: string | null;
  message?: string;
  open: boolean;
  // 参加処理中（多重押下防止）。true の間ボタンは disabled・文言は「参加中…」。
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
};

export function InviteCodeDialogView({
  inviteCode,
  hostName,
  roomName,
  message,
  open,
  pending,
  onOpenChange,
  onConfirm,
}: InviteCodeDialogViewProps) {
  const t = useTranslations("app.invite");
  const theme = roomName?.trim();
  const joinButton = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        data-testid="invite-dialog"
        // 招待を開いた人は参加しに来ているので、Enter で参加できるようにする
        // （AlertDialog の既定はキャンセル）。
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          joinButton.current?.focus();
        }}
      >
        <AlertDialogHeader>
          {/* 狭い幅でも見出しとテーマを語の途中で折り返さない（auto-phrase 非対応の環境は pretty だけ効く）。 */}
          <AlertDialogTitle className="text-pretty [word-break:auto-phrase]">
            {t("confirmTitle", { hostName })}
          </AlertDialogTitle>
        </AlertDialogHeader>
        {theme ? (
          // 区切りの無い長いテーマは、ダイアログを広げずに幅で折り返す（wrap-anywhere）。
          <AlertDialogDescription className="wrap-anywhere font-semibold text-foreground [word-break:auto-phrase]">
            {t("themeLabel")}
            {theme}
          </AlertDialogDescription>
        ) : (
          <AlertDialogDescription className="font-mono font-semibold text-foreground">
            {inviteCode}
          </AlertDialogDescription>
        )}
        {message && (
          <p
            role="alert"
            className="text-base text-danger-text leading-relaxed"
          >
            {message}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>
            {t("cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            ref={joinButton}
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
            disabled={pending}
            data-testid="invite-join-action"
          >
            {pending ? t("joining") : t("join")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
