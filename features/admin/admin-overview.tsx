"use client";
import {
  type ReactElement,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type AdminExportFormat,
  type AdminOverview as AdminOverviewData,
  AdminOverviewSchema,
  type AdminPeriod,
} from "@/contracts/admin-overview";
import {
  DEFAULT_PERIOD_DAYS,
  exportFileName,
  exportParams,
  presetPeriod,
} from "./admin-content";
import { AdminOverviewView } from "./admin-overview-view";

export function AdminOverview({
  retentionDays = 180,
}: {
  // 成果の保存日数（OUTCOME_RETENTION_DAYS）。0 は完了から24時間。
  retentionDays?: number;
}): ReactElement {
  const [period, setPeriod] = useState<AdminPeriod>(() =>
    presetPeriod(DEFAULT_PERIOD_DAYS, Date.now()),
  );
  const [preset, setPreset] = useState<number | null>(DEFAULT_PERIOD_DAYS);
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // ログイン切れや期間の誤りで断られたときは、取り直しても同じ結果になる。
  const [retryable, setRetryable] = useState(true);
  const [exporting, setExporting] = useState<AdminExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const sequence = useRef(0);

  const load = useCallback(async (target: AdminPeriod) => {
    const ticket = ++sequence.current;
    setLoading(true);
    setError(null);
    setRetryable(true);
    try {
      const response = await fetch(
        `/api/admin/overview?${new URLSearchParams(target)}`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        if (ticket === sequence.current)
          setRetryable(![400, 401].includes(response.status));
        throw new Error(
          response.status === 401
            ? "ログインしてください。"
            : response.status === 400
              ? "期間を確認してください。"
              : "利用状況を取得できませんでした。再試行してください。",
        );
      }
      const parsed = AdminOverviewSchema.parse(await response.json());
      if (ticket === sequence.current) setOverview(parsed);
    } catch (caught) {
      if (ticket !== sequence.current) return;
      setOverview(null);
      setError(
        caught instanceof Error && caught.message.endsWith("。")
          ? caught.message
          : "利用状況を取得できませんでした。再試行してください。",
      );
    } finally {
      if (ticket === sequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(period);
  }, [load, period]);

  async function exportOutcomes(format: AdminExportFormat): Promise<void> {
    setExporting(format);
    setExportError(null);
    try {
      const response = await fetch(
        `/api/admin/outcomes/export?${exportParams(period, format)}`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: unknown;
        } | null;
        setExportError(
          response.status === 422 && typeof body?.error === "string"
            ? body.error
            : "書き出せませんでした。時間をおいて再試行してください。",
        );
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = exportFileName(
        response.headers.get("Content-Disposition"),
        period,
        format,
      );
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError(
        "書き出せませんでした。接続を確認して再試行してください。",
      );
    } finally {
      setExporting(null);
    }
  }

  return (
    <AdminOverviewView
      period={period}
      preset={preset}
      loading={loading}
      error={error}
      overview={overview}
      exporting={exporting}
      exportError={exportError}
      onPreset={(days) => {
        setPreset(days);
        setPeriod(presetPeriod(days, Date.now()));
      }}
      onCustomPeriod={(next) => {
        setPreset(null);
        setPeriod(next);
      }}
      onRetry={retryable ? () => void load(period) : undefined}
      onExport={(format) => void exportOutcomes(format)}
      retentionDays={retentionDays}
    />
  );
}
