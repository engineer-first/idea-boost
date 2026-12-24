"use client";
import { Ellipsis } from "lucide-react";
import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollRegion } from "@/components/ui/scroll-region";
import {
  FEEDBACK_KINDS,
  FEEDBACK_TARGETS,
  type FeedbackRecord,
} from "@/contracts/feedback";
export type FeedbackFilters = {
  kind: string;
  target: string;
  from: string;
  to: string;
};
export type FeedbackListViewProps = {
  items: FeedbackRecord[];
  filters: FeedbackFilters;
  loading: boolean;
  error: string | null;
  nextCursor: string | null;
  canReadOutcomes: boolean;
  // 閲覧権限が無いと分かったときは、試しても結果の変わらない絞り込みと更新を出さない。
  forbidden?: boolean;
  onFilter: (patch: Partial<FeedbackFilters>) => void;
  onRefresh: () => void;
  // 権限や条件で断られたときは渡さず、押しても結果の変わらない再試行を出さない。
  onRetry?: () => void;
  onMore: () => void;
};
const fieldClass =
  "block min-h-11 w-full min-w-0 rounded-md border bg-background px-2 text-base text-foreground";
const labelClass = "min-w-0 text-xs text-muted-foreground";

function dayText(time: number): string {
  return new Date(time).toLocaleDateString("ja-JP", {
    month: "numeric",
    day: "numeric",
    weekday: "short",
  });
}

function clockText(time: number): string {
  return new Date(time).toLocaleTimeString("ja-JP", {
    hour: "numeric",
    minute: "2-digit",
  });
}

// 届いた順のまま、続いている同じ日の意見を 1 つにまとめる。
function groupByDay(
  items: FeedbackRecord[],
): Array<{ day: string; items: FeedbackRecord[] }> {
  const groups: Array<{ day: string; items: FeedbackRecord[] }> = [];
  for (const item of items) {
    const day = dayText(item.createdAt);
    const last = groups.at(-1);
    if (last?.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}

// 開かずに上から下へ流して読む一覧。本文の左端はどの行でも同じ位置にそろえ、
// 日付は左の余白に 1 日 1 回だけ出す。
export function FeedbackListView({
  items,
  filters,
  loading,
  error,
  nextCursor,
  canReadOutcomes,
  forbidden = false,
  onFilter,
  onRefresh,
  onRetry,
  onMore,
}: FeedbackListViewProps): ReactElement {
  const failure = error ? (
    <div role="alert" className="space-y-2">
      <p>{error}</p>
      {items.length ? (
        <p className="text-base text-muted-foreground">
          表示済みの意見は残っています。続きから再試行できます。
        </p>
      ) : null}
      {onRetry ? (
        <Button
          variant="secondary"
          className="min-h-11"
          disabled={loading}
          onClick={onRetry}
        >
          再試行
        </Button>
      ) : null}
    </div>
  ) : null;
  return (
    <ScrollRegion
      as="main"
      aria-labelledby="feedback-list-title"
      className="min-h-0 flex-1 overflow-y-auto bg-background p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-8 sm:py-6"
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <h1
            id="feedback-list-title"
            className="flex min-h-11 items-center text-2xl font-semibold"
          >
            利用者の意見
          </h1>
          {forbidden ? null : (
            <div className="grid w-full min-w-0 grid-cols-2 items-end gap-3 lg:ml-auto lg:flex lg:w-auto">
              <label className={`${labelClass} lg:w-32`}>
                種類で絞る
                <select
                  className={fieldClass}
                  value={filters.kind}
                  onChange={(e) => onFilter({ kind: e.target.value })}
                >
                  <option value="">すべて</option>
                  {Object.entries(FEEDBACK_KINDS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={`${labelClass} lg:w-44`}>
                対象で絞る
                <select
                  className={fieldClass}
                  value={filters.target}
                  onChange={(e) => onFilter({ target: e.target.value })}
                >
                  <option value="">すべて</option>
                  {FEEDBACK_TARGETS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className={`${labelClass} lg:w-52`}>
                送信日時（開始）
                <input
                  type="datetime-local"
                  value={filters.from}
                  onChange={(e) => onFilter({ from: e.target.value })}
                  className={fieldClass}
                />
              </label>
              <label className={`${labelClass} lg:w-52`}>
                送信日時（終了）
                <input
                  type="datetime-local"
                  value={filters.to}
                  onChange={(e) => onFilter({ to: e.target.value })}
                  className={fieldClass}
                />
              </label>
              <Button
                variant="outline"
                className="min-h-11 px-4 max-lg:justify-self-start"
                onClick={onRefresh}
                disabled={loading}
              >
                更新
              </Button>
            </div>
          )}
        </header>
        {forbidden ? (
          <p role="alert">{error}</p>
        ) : (
          <>
            {loading ? <p role="status">読み込み中…</p> : null}
            {!items.length ? failure : null}
            {!loading && !error && items.length === 0 ? (
              <p>条件に合う意見はありません。</p>
            ) : null}
            {groupByDay(items).map((group) => (
              <section
                key={group.items[0].id}
                aria-label={group.day}
                className="grid gap-x-6 lg:grid-cols-[6rem_minmax(0,1fr)]"
              >
                {/* 地の色は、下を本文が通る狭い幅だけ。広い幅で塗ると main の枠（フォーカス）を隠す。 */}
                <h2 className="sticky -top-4 z-10 self-start bg-background py-3 text-base font-bold tabular-nums sm:-top-6 lg:bg-transparent">
                  {group.day}
                </h2>
                <ul className="divide-y">
                  {group.items.map((item) => (
                    <FeedbackRow
                      key={item.id}
                      item={item}
                      canReadOutcomes={canReadOutcomes}
                    />
                  ))}
                </ul>
              </section>
            ))}
            {items.length ? failure : null}
            {!error && nextCursor ? (
              <Button
                variant="secondary"
                className="min-h-11 px-4 lg:ml-30"
                disabled={loading}
                onClick={onMore}
              >
                さらに表示
              </Button>
            ) : null}
          </>
        )}
        {/* 読み方の注意は毎回は読まないので、一覧の後ろに置く。 */}
        <footer className="text-xs text-muted-foreground">
          <p>Idea Boost · 改善のための記録</p>
          <p>
            任意で届いた投稿です。投稿件数は人数ではなく、無回答は好評や問題なしを表しません。送信から30日間表示します。日時はお使いの端末の時刻です。
          </p>
        </footer>
      </div>
    </ScrollRegion>
  );
}

function FeedbackRow({
  item,
  canReadOutcomes,
}: {
  item: FeedbackRecord;
  canReadOutcomes: boolean;
}): ReactElement {
  return (
    <li className="grid min-w-0 gap-x-4 gap-y-1 py-3 lg:grid-cols-[6rem_minmax(0,1fr)_19rem]">
      <span className="text-sm leading-7 font-bold">
        {FEEDBACK_KINDS[item.kind]}
      </span>
      <p className="max-w-[42rem] min-w-0 text-base leading-7 break-words whitespace-pre-wrap [overflow-wrap:anywhere]">
        {item.body || "文章なし（種類のみ）"}
      </p>
      <div className="flex min-w-0 items-start justify-between gap-2 text-sm text-muted-foreground">
        <div className="min-w-0 leading-7">
          <p className="flex gap-3">
            <time
              dateTime={new Date(item.createdAt).toISOString()}
              className="shrink-0 whitespace-nowrap tabular-nums"
            >
              {clockText(item.createdAt)}
            </time>
            <span className="min-w-0 [word-break:auto-phrase]">
              {FEEDBACK_TARGETS.find((t) => t.value === item.target)?.label ??
                "ステップ不明"}
            </span>
          </p>
          <div className="flex flex-wrap gap-x-3">
            {item.target === "app" ? (
              <p>
                使いやすさ：
                <span className="font-bold text-foreground">
                  {item.rating === null ? "未回答" : `${item.rating} / 5`}
                </span>
              </p>
            ) : null}
            {canReadOutcomes ? (
              <a
                className="underline underline-offset-4"
                href={`/shared-outcomes?roomId=${encodeURIComponent(item.roomId)}`}
              >
                共有成果を見る
              </a>
            ) : null}
          </div>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label="ルームID・受付ID・期限"
              className="relative -my-0.5 after:absolute after:-inset-1.5"
            >
              <Ellipsis aria-hidden />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-96 max-w-[calc(100vw-2rem)] space-y-1 text-xs break-all text-muted-foreground">
            <p>ルームID：{item.roomId}</p>
            <p>受付ID：{item.id}</p>
            <p>期限：{new Date(item.expiresAt).toLocaleString("ja-JP")}</p>
          </PopoverContent>
        </Popover>
      </div>
    </li>
  );
}
