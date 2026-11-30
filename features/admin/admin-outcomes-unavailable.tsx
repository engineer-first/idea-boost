import Link from "next/link";
import type { ReactElement } from "react";

// 運営が成果を読まない設定の環境で、共有成果の画面の代わりに出す。
export function AdminOutcomesUnavailable(): ReactElement {
  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-muted/20 p-4 sm:p-8">
      <div className="mx-auto max-w-3xl space-y-4 rounded-lg border bg-card p-6">
        <h1 className="text-2xl font-semibold">共有成果</h1>
        <p className="text-base">
          この環境では、運営は成果を見られない設定です。ルームの決定や付箋は、参加した人だけが完了したルームから見返せます。
        </p>
        <p className="text-base text-muted-foreground">
          使われたルームの数や曜日・時間帯は、本文を含まないので概要で確かめられます。
        </p>
        <Link
          href="/admin"
          className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
        >
          管理の概要へ
        </Link>
      </div>
    </main>
  );
}
