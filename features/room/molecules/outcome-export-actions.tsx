"use client";

import { Share2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { NextStep } from "@/contracts/outcome-follow-through";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { cn } from "@/lib/utils";
import { formatStepDue } from "../logic/follow-through";
import { createOutcomePng } from "../logic/outcome-png";
import { formatOutcomeText, type RoomOutcome } from "../logic/outcome-text";
import { ShareCardDialog } from "./share-card-dialog";

export type OutcomeExportActionsProps = {
  outcome: RoomOutcome;
  /** 決めた次の一歩。「テキストを保存」「成果をコピー」の文の「次に試すこと」に入れる。 */
  nextSteps?: readonly NextStep[];
  /** ボタンを横に並べる（成果の画面）か、縦に積む（盤面から開く欄）か。 */
  layout?: "row" | "column";
  onExportSuccess?: () => void;
  onExportFailure?: () => void;
};

const NO_STEPS: readonly NextStep[] = [];

/**
 * 成果を持ち帰る道具（SNS・チャットで共有、PNGで保存、テキストを保存、成果をコピー）。
 * 成果の画面と、続きの盤面の「成果」のつまみ・「持って帰る」の札から同じものを出す。
 * 保存はブラウザの中だけで作り、サーバーへは送らない。
 */
export function OutcomeExportActions({
  outcome,
  nextSteps = NO_STEPS,
  layout = "row",
  onExportSuccess,
  onExportFailure,
}: OutcomeExportActionsProps) {
  const t = useTranslations("app.roomOutcome");
  const [pngPending, setPngPending] = useState(false);
  const [pngSaved, setPngSaved] = useState(false);
  const pngSavedTimeout = useRef<number | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const [copySucceeded, setCopySucceeded] = useState(false);
  const [downloadStarted, setDownloadStarted] = useState(false);
  const [copyPending, setCopyPending] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // 開くたびに番号を進め、ダイアログを作り直して「何も載せない」既定から始める。
  const [shareSession, setShareSession] = useState(0);
  const shareButtonRef = useRef<HTMLButtonElement>(null);
  const active = useRef(true);
  const exportGeneration = useRef(0);
  const exportKey = JSON.stringify([outcome.issue, outcome.hmw, outcome.idea]);
  const generationKeyRef = useRef(exportKey);
  useLayoutEffect(() => {
    if (generationKeyRef.current === exportKey) return;

    generationKeyRef.current = exportKey;
    exportGeneration.current += 1;
  }, [exportKey]);
  const previousExportKey = useRef(exportKey);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      onExportFailure?.();
    };
  }, [onExportFailure]);
  useEffect(() => {
    if (previousExportKey.current === exportKey) return;
    previousExportKey.current = exportKey;

    if (pngSavedTimeout.current !== null) {
      window.clearTimeout(pngSavedTimeout.current);
      pngSavedTimeout.current = null;
    }

    setPngSaved(false);
    setCopyPending(false);
    setPngPending(false);
    setCopySucceeded(false);
    setCopyFailed(false);
    setDownloadStarted(false);
    setSaveFailed(false);

    onExportFailure?.();
  }, [exportKey, onExportFailure]);
  useEffect(() => {
    return () => {
      if (pngSavedTimeout.current !== null) {
        window.clearTimeout(pngSavedTimeout.current);
      }
    };
  }, []);
  const locale = useLocale() === "en" ? "en" : "ja";
  // 次の一歩は、成果画面の次の一歩カードと同じ文言（messages）で書く。日付が無いときの促しは入れない。
  const stepT = useTranslations("app.followThrough.steps");
  const nextStepLines = nextSteps.map((step) =>
    stepT("exportLine", {
      intention: step.due
        ? stepT("intention", {
            date: formatStepDue(step.due, locale),
            owner: step.owner,
            action: step.action,
          })
        : stepT("exportIntentionNoDate", {
            owner: step.owner,
            action: step.action,
          }),
      status: stepT(`status.${step.status}`),
    }),
  );
  const outputText = formatOutcomeText(
    outcome,
    new Date(),
    locale,
    nextStepLines,
  );

  function saveText() {
    if (copyPending || pngPending) return;
    setCopySucceeded(false);
    setCopyFailed(false);
    let url: string | undefined;
    const anchor = document.createElement("a");
    try {
      const now = new Date();
      const blob = new Blob(
        [`\uFEFF${formatOutcomeText(outcome, now, locale, nextStepLines)}`],
        {
          type: "text/plain;charset=utf-8",
        },
      );
      url = URL.createObjectURL(blob);
      anchor.href = url;
      const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      anchor.download = `idea-boost-outcome-${localDate}.txt`;
      document.body.append(anchor);
      anchor.click();
      setDownloadStarted(true);
      setSaveFailed(false);
      setCopySucceeded(false);
      setCopyFailed(false);
      onExportSuccess?.();
      void captureAnalyticsEvent("outcome_exported", { format: "text" });
    } catch {
      setDownloadStarted(false);
      setSaveFailed(true);
      onExportFailure?.();
    } finally {
      anchor.remove();
      if (url) {
        const objectUrl = url;
        setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
      }
    }
  }

  async function savePng() {
    if (copyPending || pngPending) return;

    const generation = exportGeneration.current;
    const currentOutcome = { ...outcome };
    const now = new Date();

    setPngPending(true);

    if (pngSavedTimeout.current !== null) {
      window.clearTimeout(pngSavedTimeout.current);
      pngSavedTimeout.current = null;
    }

    setPngSaved(false);

    if (copySucceeded || downloadStarted) {
      onExportFailure?.();
    }

    setCopySucceeded(false);
    setCopyFailed(false);
    setDownloadStarted(false);
    setSaveFailed(false);

    let objectUrl: string | undefined;
    let anchor: HTMLAnchorElement | undefined;

    try {
      // サーバーには送らず、ブラウザ内でCanvasを生成する。
      const blob = await createOutcomePng(currentOutcome, locale);

      // 生成中に画面を離れた・権限が失効した・成果が変わった場合は破棄。
      if (!active.current || generation !== exportGeneration.current) {
        return;
      }

      objectUrl = URL.createObjectURL(blob);
      anchor = document.createElement("a");

      const localDate = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0"),
        String(now.getDate()).padStart(2, "0"),
      ].join("-");

      anchor.href = objectUrl;
      anchor.download = `idea-boost-outcome-${localDate}.png`;

      document.body.append(anchor);
      anchor.click();

      setDownloadStarted(true);
      setSaveFailed(false);
      setPngSaved(true);

      pngSavedTimeout.current = window.setTimeout(() => {
        setPngSaved(false);
        pngSavedTimeout.current = null;
      }, 5000);

      onExportSuccess?.();
      void captureAnalyticsEvent("outcome_exported", { format: "png" });
    } catch (error) {
      console.error("[PNG保存失敗]", error);

      if (!active.current || generation !== exportGeneration.current) {
        return;
      }

      setDownloadStarted(false);
      setSaveFailed(true);
      onExportFailure?.();
    } finally {
      anchor?.remove();

      if (objectUrl) {
        const url = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
      }

      if (active.current && generation === exportGeneration.current) {
        setPngPending(false);
      }
    }
  }

  async function copyText() {
    if (copyPending || pngPending) return;
    const generation = exportGeneration.current;
    setCopyPending(true);
    if (copySucceeded || downloadStarted) onExportFailure?.();
    setCopySucceeded(false);
    setCopyFailed(false);
    setSaveFailed(false);
    setDownloadStarted(false);
    try {
      await navigator.clipboard.writeText(
        formatOutcomeText(outcome, new Date(), locale, nextStepLines),
      );
      if (!active.current || generation !== exportGeneration.current) return;
      setCopySucceeded(true);
      setCopyFailed(false);
      onExportSuccess?.();
      void captureAnalyticsEvent("outcome_exported", { format: "copy" });
    } catch {
      if (!active.current || generation !== exportGeneration.current) return;
      onExportFailure?.();
      setCopySucceeded(false);
      setCopyFailed(true);
    } finally {
      if (active.current && generation === exportGeneration.current)
        setCopyPending(false);
    }
  }

  return (
    <>
      <div
        className={cn(
          "flex gap-3",
          layout === "row"
            ? "mt-4 flex-wrap items-center"
            : "flex-col items-stretch",
        )}
      >
        <Button
          ref={shareButtonRef}
          className="min-h-11"
          variant="outline"
          type="button"
          onClick={() => {
            setShareSession((session) => session + 1);
            setShareOpen(true);
          }}
        >
          <Share2 aria-hidden="true" />
          {t("share")}
        </Button>

        <Button
          className="min-h-11"
          variant="outline"
          type="button"
          onClick={() => void savePng()}
          disabled={copyPending || pngPending}
        >
          {pngPending ? t("pngPending") : pngSaved ? t("saved") : t("savePng")}
        </Button>

        <Button
          className="min-h-11"
          type="button"
          variant="outline"
          onClick={saveText}
          disabled={copyPending || pngPending}
        >
          {t("saveText")}
        </Button>

        <Button
          className="min-h-11"
          type="button"
          variant="outline"
          onClick={() => void copyText()}
          disabled={copyPending || pngPending}
        >
          {copyPending ? t("copyPending") : t("copy")}
        </Button>
      </div>
      {/* 閉じ終えるまで部品を外さず、閉じたらフォーカスを開いたボタンへ戻す。 */}
      <ShareCardDialog
        key={shareSession}
        outcome={outcome}
        open={shareOpen}
        onOpenChange={setShareOpen}
        onClosed={() => shareButtonRef.current?.focus()}
      />
      {downloadStarted ? (
        <p role="status" className="mt-3 text-base">
          {t("downloadStarted")}
        </p>
      ) : null}
      {copySucceeded ? (
        <p role="status" className="mt-3 text-base">
          {t("copied")}
        </p>
      ) : null}
      {saveFailed ? (
        <p role="alert" className="mt-3 text-base text-destructive">
          {t("saveFailed")}
        </p>
      ) : null}
      {copyFailed ? (
        <div className="mt-4 rounded-lg border border-destructive/40 bg-background p-4">
          <p role="alert" className="text-base">
            {t("copyFailed")}
          </p>
          <textarea
            readOnly
            aria-label={t("copyAll")}
            className="mt-3 h-56 w-full rounded-md border p-3 text-base"
            value={outputText}
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      ) : null}
    </>
  );
}
