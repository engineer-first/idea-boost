import Link from "next/link";
import type { ReactElement } from "react";
import {
  DATA_DELETION_CAUSE_LABELS,
  DATA_DELETION_TARGET_LABELS,
  type DataDeletionRecord,
} from "@/contracts/data-deletion";

export type AdminDeletionsViewProps =
  | {
      state: "ready";
      records: DataDeletionRecord[];
      // 続きがあるときの古い記録への URL。無ければ null。
      nextHref: string | null;
    }
  | { state: "forbidden" | "unavailable" };

function formatTime(value: number): string {
  return new Intl.DateTimeFormat("ja-JP", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Tokyo",
  }).format(value);
}

export function AdminDeletionsView(
  props: AdminDeletionsViewProps,
): ReactElement {
  return (
    <main
      // 記録が画面の高さを超えると main の中をスクロールする。中に押せる部品が無いこともあるので、
      // キーボードでも下の記録まで動かせるよう、領域自体を Tab で選べるようにする。
      // biome-ignore lint/a11y/noNoninteractiveTabindex: スクロールする記録をキーボードでも読めるようにする。
      tabIndex={0}
      aria-labelledby="admin-deletions-title"
      className="min-h-0 flex-1 overflow-y-auto bg-muted/20 p-4 sm:p-8 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <div className="mx-auto max-w-6xl space-y-6 rounded-lg border bg-card p-6 sm:p-10">
        <header className="space-y-2">
          <h1 id="admin-deletions-title" className="text-2xl font-semibold">
            削除の記録
          </h1>
          <p className="text-base text-muted-foreground">
            共有成果・進行記録・完了ルームの見返しを、いつ・なぜ消したかの記録です。消した内容や参加者は残していません。
          </p>
        </header>
        {props.state === "forbidden" && (
          <p role="alert">この画面を見る管理者の資格がありません。</p>
        )}
        {props.state === "unavailable" && (
          <p role="alert">
            削除の記録を取得できませんでした。時間をおいて再読み込みしてください。
          </p>
        )}
        {props.state === "ready" && props.records.length === 0 && (
          <p className="text-base text-muted-foreground">
            削除の記録はまだありません。
          </p>
        )}
        {props.state === "ready" && props.records.length > 0 && (
          <section
            // 狭い幅では表が枠の中で横にスクロールし、右の列は枠の先にある。枠の中に押せる部品が無いので、
            // キーボードでも右の列まで動かせるよう、枠自体を Tab で選べるようにする。
            // biome-ignore lint/a11y/noNoninteractiveTabindex: 横にスクロールする表をキーボードでも読めるようにする。
            tabIndex={0}
            aria-label="削除の記録の表"
            className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <table className="w-full text-left text-sm">
              <thead className="border-b text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    日時
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    ルーム
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    消したもの
                  </th>
                  <th scope="col" className="py-2 pr-4 font-medium">
                    理由
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    削除した人
                  </th>
                </tr>
              </thead>
              <tbody>
                {props.records.map((record) => (
                  <tr key={record.id} className="border-b align-top">
                    <td className="py-2 pr-4 whitespace-nowrap tabular-nums">
                      {formatTime(record.deletedAt)}
                    </td>
                    {record.roomDisplayId === null ? (
                      // 表示 ID を持たない前からの記録は、内部の ID で出す。
                      <td className="max-lg:min-w-48 py-2 pr-4 font-mono text-xs break-all">
                        {record.roomId}
                      </td>
                    ) : (
                      // 共有成果の一覧・詳細と同じ呼び方にし、内部の ID は照合用にマウスを乗せたときだけ見せる。
                      <td className="py-2 pr-4 whitespace-nowrap">
                        <span title={record.roomId}>
                          ルーム #{record.roomDisplayId}
                        </span>
                      </td>
                    )}
                    <td className="py-2 pr-4 whitespace-nowrap">
                      {DATA_DELETION_TARGET_LABELS[record.target]}
                    </td>
                    <td className="py-2 pr-4 whitespace-nowrap">
                      {DATA_DELETION_CAUSE_LABELS[record.cause]}
                    </td>
                    {/* 折り返せる列は狭い幅で1文字幅まで縮むので、読める幅を保ち、はみ出す分は表の横スクロールで見せる。 */}
                    <td className="max-lg:min-w-48 py-2 break-all">
                      {record.requestedBy === null
                        ? "—"
                        : (record.requestedByEmail ?? record.requestedBy)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {props.state === "ready" && props.nextHref && (
          <Link
            href={props.nextHref}
            className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
          >
            古い記録を見る
          </Link>
        )}
      </div>
    </main>
  );
}
