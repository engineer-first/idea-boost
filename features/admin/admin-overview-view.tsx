"use client";
import { Download, RefreshCw } from "lucide-react";
import Link from "next/link";
import { type FormEvent, type ReactElement, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ADMIN_EXPIRING_SOON_DAYS,
  ADMIN_EXPORT_LIMIT,
  type AdminExportFormat,
  type AdminOverview,
  type AdminPeriod,
  AdminPeriodSchema,
} from "@/contracts/admin-overview";
import { FEEDBACK_KINDS } from "@/contracts/feedback";
import {
  formatAverage,
  formatRate,
  PERIOD_PRESETS,
  WEEKDAY_LABELS,
} from "./admin-content";

export type AdminOverviewViewProps = {
  period: AdminPeriod;
  preset: number | null;
  loading: boolean;
  error: string | null;
  overview: AdminOverview | null;
  exporting: AdminExportFormat | null;
  exportError: string | null;
  onPreset: (days: number) => void;
  onCustomPeriod: (period: AdminPeriod) => void;
  // ログイン切れや期間の誤りで断られたときは渡さず、押しても結果の変わらない再試行を出さない。
  onRetry?: () => void;
  onExport: (format: AdminExportFormat) => void;
  // 成果の保存日数（OUTCOME_RETENTION_DAYS）。0 は完了から24時間。
  retentionDays: number;
};

export function AdminOverviewView({
  period,
  preset,
  loading,
  error,
  overview,
  exporting,
  exportError,
  onPreset,
  onCustomPeriod,
  onRetry,
  onExport,
  retentionDays,
}: AdminOverviewViewProps): ReactElement {
  const usage = overview?.usage ?? null;
  const feedback = overview?.feedback ?? null;
  const noPermission = overview !== null && usage === null && feedback === null;
  // 運営が成果を読まない設定では、本文に由来する数字・書き出しを出さない。
  const content = overview?.outcomeContent ?? true;
  return (
    <main className="min-h-0 flex-1 overflow-y-auto bg-muted/20 p-4 sm:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold">管理の概要</h1>
          <p className="max-w-prose text-pretty text-base text-muted-foreground [word-break:auto-phrase]">
            この環境で使われたルームと成果、届いた意見を期間ごとにまとめて見られます。
          </p>
        </header>

        <PeriodPicker
          period={period}
          preset={preset}
          disabled={loading}
          onPreset={onPreset}
          onCustomPeriod={onCustomPeriod}
          retentionDays={retentionDays}
        />

        {loading && (
          <p role="status" className="rounded-lg border bg-card p-6">
            利用状況を読み込んでいます…
          </p>
        )}
        {!loading && error && (
          <div
            role="alert"
            className="space-y-3 rounded-lg border border-destructive/40 bg-card p-6 text-destructive"
          >
            <p>{error}</p>
            {onRetry ? (
              <Button
                variant="secondary"
                className="min-h-11"
                onClick={onRetry}
              >
                <RefreshCw aria-hidden />
                再試行
              </Button>
            ) : null}
          </div>
        )}
        {!loading && noPermission && (
          <p className="rounded-lg border bg-card p-6">
            管理の権限がありません。成果や意見を見るには、管理者に閲覧の権限を付けてもらってください。
          </p>
        )}

        {!loading && !error && overview && !noPermission && (
          <>
            {usage && !content && (
              <p className="rounded-lg border bg-card p-4 text-base">
                この環境では、運営は成果の本文を見られない設定です。数えるのは使われたルームの数と曜日・時間帯だけで、決定の数・参加人数・成果の書き出しは出しません。
              </p>
            )}
            <section aria-labelledby="admin-summary" className="space-y-3">
              <h2 id="admin-summary" className="text-xl font-semibold">
                数字で見る
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {usage && (
                  <>
                    <Stat
                      label="使われたルーム"
                      value={`${usage.rooms}件`}
                      note="期間内に最後に使われたルーム"
                    />
                    {content && (
                      <>
                        <Stat
                          label="アイデアまで決めたルーム"
                          value={`${usage.decidedRooms}件（${formatRate(usage.decidedRooms, usage.rooms)}）`}
                          note="課題・問い・アイデアの3つが決まったルーム"
                        />
                        <Stat
                          label="1ルームの平均参加人数"
                          value={formatAverage(
                            usage.participants,
                            usage.roomsWithParticipants,
                          )}
                          note={`延べ${usage.participants}人（人数を記録した${usage.roomsWithParticipants}件）`}
                        />
                      </>
                    )}
                  </>
                )}
                {feedback && (
                  <Stat
                    label="届いた意見"
                    value={`${feedback.total}件`}
                    note={
                      Object.entries(feedback.byKind)
                        .filter(([, count]) => count > 0)
                        .map(
                          ([kind, count]) =>
                            `${FEEDBACK_KINDS[kind as keyof typeof FEEDBACK_KINDS]}${count}`,
                        )
                        .join("・") || "意見はありません"
                    }
                    href="/feedback"
                    linkLabel="意見を読む"
                  />
                )}
              </div>
              {usage && content && usage.expiringSoon > 0 && (
                <p className="rounded-lg border border-warning/30 bg-warning-soft p-4 text-base text-warning">
                  {ADMIN_EXPIRING_SOON_DAYS}日以内に消える成果が
                  {usage.expiringSoon}
                  件あります。残したい成果は、消える前に書き出してください。
                  <Link
                    href="/shared-outcomes"
                    className="ml-1 underline underline-offset-4"
                  >
                    共有成果を見る
                  </Link>
                </p>
              )}
            </section>

            {usage && (
              <section aria-labelledby="admin-when" className="space-y-3">
                <h2 id="admin-when" className="text-xl font-semibold">
                  使われた曜日と時間帯
                </h2>
                <p className="text-base text-muted-foreground">
                  {content
                    ? "ルームの進行が最初に記録された時刻（日本時間）で数えます。"
                    : "ルームが最後に使われた時刻（日本時間）で数えます。"}
                </p>
                <div className="grid gap-3 lg:grid-cols-[1fr_2fr]">
                  <BarChart
                    title="曜日ごとのルーム数"
                    labels={WEEKDAY_LABELS}
                    values={usage.byWeekday}
                  />
                  <BarChart
                    title="時間帯ごとのルーム数"
                    labels={usage.byHour.map((_, hour) => `${hour}時`)}
                    values={usage.byHour}
                    tickEvery={3}
                  />
                </div>
              </section>
            )}

            {usage && content && (
              <ExportSection
                rooms={usage.rooms}
                exporting={exporting}
                exportError={exportError}
                onExport={onExport}
              />
            )}
          </>
        )}
      </div>
    </main>
  );
}

function PeriodPicker({
  period,
  preset,
  disabled,
  onPreset,
  onCustomPeriod,
  retentionDays,
}: {
  period: AdminPeriod;
  preset: number | null;
  disabled: boolean;
  onPreset: (days: number) => void;
  onCustomPeriod: (period: AdminPeriod) => void;
  retentionDays: number;
}): ReactElement {
  const id = useId();
  const [draft, setDraft] = useState(period);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [shown, setShown] = useState(period);
  // 既定の期間ボタンで期間が変わったら、入力欄もその期間に合わせる。
  if (shown.from !== period.from || shown.to !== period.to) {
    setShown(period);
    setDraft(period);
    setInvalid(null);
  }
  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const parsed = AdminPeriodSchema.safeParse(draft);
    if (!parsed.success) {
      setInvalid(parsed.error.issues[0]?.message ?? "期間を確認してください。");
      return;
    }
    setInvalid(null);
    onCustomPeriod(parsed.data);
  }
  return (
    <section
      aria-label="期間"
      className="space-y-3 rounded-lg border bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap gap-2">
        {PERIOD_PRESETS.map((days) => (
          <Button
            key={days}
            type="button"
            variant={preset === days ? "default" : "outline"}
            aria-pressed={preset === days}
            disabled={disabled}
            className="min-h-11"
            onClick={() => onPreset(days)}
          >
            直近{days}日
          </Button>
        ))}
      </div>
      <form
        onSubmit={submit}
        className="flex flex-wrap items-end gap-3"
        noValidate
      >
        <div className="space-y-1">
          <label htmlFor={`${id}-from`} className="text-sm font-medium">
            開始日
          </label>
          <Input
            id={`${id}-from`}
            type="date"
            value={draft.from}
            onChange={(event) =>
              setDraft({ ...draft, from: event.target.value })
            }
            className="min-h-11 w-44"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor={`${id}-to`} className="text-sm font-medium">
            終了日
          </label>
          <Input
            id={`${id}-to`}
            type="date"
            value={draft.to}
            onChange={(event) => setDraft({ ...draft, to: event.target.value })}
            className="min-h-11 w-44"
          />
        </div>
        <Button
          type="submit"
          variant="secondary"
          disabled={disabled}
          className="min-h-11"
        >
          この期間で見る
        </Button>
      </form>
      {invalid && (
        <p role="alert" className="text-sm text-danger-text">
          {invalid}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        最終利用日（日本時間）で数えます。成果は
        {retentionDays === 0 ? "完了から24時間" : `${retentionDays}日`}
        で消えるため、それより前のルームは数えられません。
      </p>
    </section>
  );
}

function Stat({
  label,
  value,
  note,
  href,
  linkLabel,
}: {
  label: string;
  value: string;
  note: string;
  href?: string;
  linkLabel?: string;
}): ReactElement {
  const id = useId();
  return (
    <figure
      aria-labelledby={id}
      className="space-y-1 rounded-lg border bg-card p-4"
    >
      <figcaption id={id} className="text-sm font-medium text-muted-foreground">
        {label}
      </figcaption>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-sm text-muted-foreground">{note}</p>
      {href && (
        <Link
          href={href}
          className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          {linkLabel}
        </Link>
      )}
    </figure>
  );
}

function BarChart({
  title,
  labels,
  values,
  tickEvery = 1,
}: {
  title: string;
  labels: string[];
  values: number[];
  tickEvery?: number;
}): ReactElement {
  const max = Math.max(1, ...values);
  return (
    <figure className="rounded-lg border bg-card p-4">
      <figcaption className="text-sm font-medium">{title}</figcaption>
      <div aria-hidden className="mt-3 flex h-32 items-end gap-0.5 sm:gap-1">
        {values.map((value, index) => (
          <div
            key={labels[index]}
            className="flex h-full min-w-0 flex-1 flex-col justify-end"
          >
            <div
              className="rounded-t-sm bg-primary"
              style={{
                height: `${(value / max) * 100}%`,
                minHeight: value ? 2 : 0,
              }}
            />
          </div>
        ))}
      </div>
      <div
        aria-hidden
        className="mt-1 flex gap-0.5 text-xs text-muted-foreground sm:gap-1"
      >
        {labels.map((label, index) => (
          <span key={label} className="min-w-0 flex-1 text-center">
            {index % tickEvery === 0 ? label.replace("時", "") : ""}
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {labels.map((label, index) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{values[index]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function ExportSection({
  rooms,
  exporting,
  exportError,
  onExport,
}: {
  rooms: number;
  exporting: AdminExportFormat | null;
  exportError: string | null;
  onExport: (format: AdminExportFormat) => void;
}): ReactElement {
  const tooMany = rooms > ADMIN_EXPORT_LIMIT;
  const disabled = rooms === 0 || tooMany || exporting !== null;
  return (
    <section
      aria-labelledby="admin-export"
      className="space-y-3 rounded-lg border bg-card p-4 sm:p-5"
    >
      <h2 id="admin-export" className="text-xl font-semibold">
        成果の書き出し
      </h2>
      <p className="text-base text-muted-foreground">
        期間内の成果を、社内の報告書や表計算ソフトに貼れる形で保存します。CSV
        には決定した3つ（課題・問い・アイデア）が、Markdown
        には決定した3つと共有付箋が入ります。
      </p>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["csv", "CSV で書き出す"],
            ["markdown", "Markdown で書き出す"],
          ] as const
        ).map(([format, label]) => (
          <Button
            key={format}
            variant="secondary"
            className="min-h-11"
            disabled={disabled}
            onClick={() => onExport(format)}
          >
            <Download aria-hidden />
            {exporting === format ? "書き出しています…" : label}
          </Button>
        ))}
      </div>
      {rooms === 0 && (
        <p className="text-sm text-muted-foreground">
          この期間に書き出せる成果はありません。
        </p>
      )}
      {tooMany && (
        <p className="text-sm text-muted-foreground">
          1回に書き出せるのは{ADMIN_EXPORT_LIMIT}
          件までです。期間を短くしてください。
        </p>
      )}
      {exportError && (
        <p role="alert" className="text-sm text-danger-text">
          {exportError}
        </p>
      )}
    </section>
  );
}
