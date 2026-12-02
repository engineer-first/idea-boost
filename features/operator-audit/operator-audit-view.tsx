import Link from "next/link";
import type { JSX, ReactNode } from "react";
import type { OperatorAuditEntry } from "@/contracts/operator-audit";
import {
  formatAuditTime,
  OPERATOR_AUDIT_ACTION_LABELS,
  OPERATOR_AUDIT_DESCRIPTION,
  OPERATOR_AUDIT_PERMISSION_LABELS,
} from "./operator-audit-content";

export type OperatorAuditViewProps = {
  entries: OperatorAuditEntry[];
  /** 続きがあるときの古い記録への URL。無ければ null。 */
  nextHref: string | null;
};

function targetOf(entry: OperatorAuditEntry): ReactNode {
  // 共有成果の一覧・詳細と同じ呼び方にし、内部の ID は照合用にマウスを乗せたときだけ見せる。
  if (entry.roomId && entry.roomDisplayId)
    return <span title={entry.roomId}>ルーム #{entry.roomDisplayId}</span>;
  if (entry.targetUserId) {
    const who = entry.targetEmail ?? entry.targetUserId;
    return entry.permission
      ? `${who}（${OPERATOR_AUDIT_PERMISSION_LABELS[entry.permission]}）`
      : who;
  }
  return entry.roomId ? `ルーム ${entry.roomId}` : "—";
}

export function OperatorAuditView({
  entries,
  nextHref,
}: OperatorAuditViewProps): JSX.Element {
  return (
    <main
      // 記録が画面の高さを超えると main の中をスクロールする。中に押せる部品が無いこともあるので、
      // キーボードでも下の記録まで動かせるよう、領域自体を Tab で選べるようにする。
      // biome-ignore lint/a11y/noNoninteractiveTabindex: スクロールする記録をキーボードでも読めるようにする。
      tabIndex={0}
      aria-labelledby="operator-audit-title"
      className="min-h-0 flex-1 overflow-y-auto bg-muted/20 p-4 sm:px-8 sm:py-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <div className="mx-auto max-w-6xl space-y-6 rounded-lg border bg-card p-6 sm:p-10">
        <header className="space-y-2">
          <h1 id="operator-audit-title" className="text-2xl font-semibold">
            運営の閲覧記録
          </h1>
          <p className="text-base text-muted-foreground">
            {OPERATOR_AUDIT_DESCRIPTION}
          </p>
        </header>
        {entries.length === 0 ? (
          <p className="text-base text-muted-foreground">
            保持期間内の記録はありません。
          </p>
        ) : (
          <section
            // 狭い幅では表が枠の中で横にスクロールし、右の列は枠の先にある。枠の中に押せる部品が無いので、
            // キーボードでも右の列まで動かせるよう、枠自体を Tab で選べるようにする。
            // biome-ignore lint/a11y/noNoninteractiveTabindex: 横にスクロールする表をキーボードでも読めるようにする。
            tabIndex={0}
            aria-label="運営の閲覧記録の表"
            className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <table className="w-full text-left">
              <thead className="border-b text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    日時
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    操作した人
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    操作
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    対象
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id} className="border-b align-top">
                    <td className="py-2 pr-4 whitespace-nowrap">
                      {formatAuditTime(entry.createdAt)}
                    </td>
                    {/* 折り返せる列は狭い幅で1文字幅まで縮むので、読める幅を保ち、はみ出す分は表の横スクロールで見せる。 */}
                    <td className="max-lg:min-w-48 py-2 pr-4 break-all">
                      {entry.actorEmail ?? entry.actorUserId}
                    </td>
                    <td className="py-2 pr-4 whitespace-nowrap">
                      {OPERATOR_AUDIT_ACTION_LABELS[entry.action]}
                    </td>
                    <td className="max-lg:min-w-48 py-2 break-all">
                      {targetOf(entry)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {nextHref && (
          <Link
            href={nextHref}
            className="inline-flex min-h-11 items-center text-primary underline underline-offset-4"
          >
            さらに古い記録
          </Link>
        )}
      </div>
    </main>
  );
}

export function OperatorAuditUnavailableView({
  forbidden,
}: {
  forbidden: boolean;
}): JSX.Element {
  return (
    <main className="px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <h1 className="text-2xl font-semibold">運営の閲覧記録</h1>
        <p role="alert" className="mt-4">
          {forbidden
            ? "この画面を見る権限がありません。"
            : "記録を取得できませんでした。時間をおいて再読み込みしてください。"}
        </p>
      </div>
    </main>
  );
}
