"use client";

import Link from "next/link";
import type { JSX } from "react";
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
import {
  ACCOUNT_DELETION_IDENTITY,
  ACCOUNT_DELETION_KEPT,
  ACCOUNT_DELETION_REMOVED,
} from "../logic/account-deletion-copy";

export type AccountDeletionViewProps = {
  sessionKind: "guest" | "account";
  confirming: boolean;
  pending: boolean;
  error: string | null;
  onConfirmingChange: (open: boolean) => void;
  onConfirm: () => void;
};

/** 退会を終えた後の画面。Cookie を消した後に表示するため、ログインに頼らない。 */
export function AccountDeletedView(): JSX.Element {
  return (
    <main className="flex-1 bg-muted/30 p-6">
      <section className="mx-auto max-w-2xl space-y-4 rounded-lg border bg-card p-6 sm:p-10">
        <h1 className="text-2xl font-semibold">アカウントを削除しました</h1>
        <p className="leading-relaxed">
          ご利用ありがとうございました。この端末のログインも消しました。
        </p>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
        >
          トップへ
        </Link>
      </section>
    </main>
  );
}

export function AccountDeletionView({
  sessionKind,
  confirming,
  pending,
  error,
  onConfirmingChange,
  onConfirm,
}: AccountDeletionViewProps): JSX.Element {
  return (
    <main className="flex-1 bg-muted/30 p-6">
      <section className="mx-auto max-w-2xl space-y-8 rounded-lg border bg-card p-6 sm:p-10">
        <header className="space-y-3">
          <h1 className="text-2xl font-semibold">アカウントを削除する</h1>
          <p className="leading-relaxed">
            {sessionKind === "guest" ? "ゲストの本人情報" : "アカウント"}
            と、あなたに結び付いたデータを削除します。削除は取り消せません。ほかの端末のログインも使えなくなります。
          </p>
        </header>
        <section className="space-y-2">
          <h2 className="font-semibold">削除するもの</h2>
          <ul className="list-disc space-y-1 pl-6 leading-relaxed">
            {[
              ACCOUNT_DELETION_IDENTITY[sessionKind],
              ...ACCOUNT_DELETION_REMOVED.slice(1),
            ].map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
        <section className="space-y-2">
          <h2 className="font-semibold">残るもの</h2>
          <ul className="list-disc space-y-1 pl-6 leading-relaxed">
            {ACCOUNT_DELETION_KEPT.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="leading-relaxed">
            持ち帰りたい成果は、削除する前にテキスト保存・コピーしてください。
          </p>
        </section>
        {error && (
          <p role="alert" className="break-all text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <Button
            type="button"
            variant="destructive"
            className="min-h-11"
            disabled={pending}
            onClick={() => onConfirmingChange(true)}
          >
            {pending ? "削除しています…" : "アカウントを削除する"}
          </Button>
          <Link
            href="/privacy"
            className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
          >
            保存とプライバシーについて
          </Link>
        </div>
      </section>
      <AlertDialog open={confirming} onOpenChange={onConfirmingChange}>
        <AlertDialogContent className="max-h-[calc(100dvh-2rem)] max-w-md overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>本当に削除しますか？</AlertDialogTitle>
            <AlertDialogDescription>
              削除は取り消せません。参加中のルームからも外れ、完了したルームの成果は見返せなくなります。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">
              キャンセル
            </AlertDialogCancel>
            <AlertDialogAction
              className="min-h-11 bg-destructive text-white hover:bg-destructive/90"
              onClick={onConfirm}
            >
              削除する
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
