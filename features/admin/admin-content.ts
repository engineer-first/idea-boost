import type { AdminPeriod } from "@/contracts/admin-overview";

const DAY_MS = 24 * 60 * 60 * 1000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export const PERIOD_PRESETS = [7, 30, 90, 180] as const;
export const DEFAULT_PERIOD_DAYS = 30;
export const WEEKDAY_LABELS = ["日", "月", "火", "水", "木", "金", "土"];

function jstDate(time: number): string {
  return new Date(time + JST_OFFSET_MS).toISOString().slice(0, 10);
}

// 日本時間の今日を終了日にし、今日を含めて days 日分さかのぼる。
export function presetPeriod(days: number, now: number): AdminPeriod {
  return { from: jstDate(now - (days - 1) * DAY_MS), to: jstDate(now) };
}

export function formatRate(part: number, total: number): string {
  return total === 0 ? "—" : `${Math.round((part / total) * 100)}%`;
}

export function formatAverage(total: number, count: number): string {
  return count === 0 ? "未記録" : `${Math.round((total / count) * 10) / 10}人`;
}

export function exportParams(
  period: AdminPeriod,
  format: "csv" | "markdown",
): URLSearchParams {
  return new URLSearchParams({ ...period, format });
}

// Content-Disposition の filename を取り出す。読めなければ既定の名前にする。
export function exportFileName(
  header: string | null,
  period: AdminPeriod,
  format: "csv" | "markdown",
): string {
  const name = header?.match(/filename="([^"]+)"/)?.[1];
  return (
    name ??
    `idea-boost-outcomes-${period.from}_${period.to}.${format === "csv" ? "csv" : "md"}`
  );
}
