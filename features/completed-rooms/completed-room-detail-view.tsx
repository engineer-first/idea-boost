"use client";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { CompletedRoom } from "@/contracts/completed-rooms";
import type { NextStep } from "@/contracts/outcome-follow-through";
import {
  type FeedbackControls,
  FeedbackPanel,
  FeedbackPrompt,
} from "@/features/feedback";
import {
  type OutcomeMapAlternativesState,
  RoomOutcomeView,
} from "@/features/room";
import { formatDeletedDate } from "./completed-rooms-content";

function formatCompactCompletedDate(value: number): string {
  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Tokyo",
  }).format(value);
}
export type CompletedRoomDetailViewProps = {
  reflection?: ReactNode;
  /** ② モックアップを作る段。 */
  mockup?: ReactNode;
  /** ③ AI と PRD を作る段。 */
  canvas?: ReactNode;
  followThrough?: ReactNode;
  /** まとめマップの、ほかに出た案の枝。 */
  mapAlternatives?: OutcomeMapAlternativesState;
  /** 決めた次の一歩。成果の「テキストを保存」「成果をコピー」の文に入れる。 */
  nextSteps?: readonly NextStep[];
  accountLink?: ReactNode;
  feedback?: FeedbackControls;
  room: CompletedRoom | null;
  loading: boolean;
  error: string | null;
  // 管理者が消した成果を開いたときの、消した日時。再取得しても戻らないので再取得を出さない。
  deletedAt?: number | null;
  expanded: boolean;
  /** 検討の経緯（場面の盤面と帯）。開いているときだけ出す。 */
  history?: ReactNode;
  // 期限切れ・本人でないなど、取り直しても結果が変わらない失敗では渡さず、再取得を出さない。
  onRetry?: () => void;
  onToggle: () => void;
};
export function CompletedRoomDetailView({
  reflection,
  mockup,
  canvas,
  followThrough,
  mapAlternatives,
  nextSteps,
  feedback,
  room,
  accountLink,
  loading,
  error,
  deletedAt = null,
  expanded,
  history,
  onRetry,
  onToggle,
}: CompletedRoomDetailViewProps) {
  const feedbackButtonRef = useRef<HTMLButtonElement>(null);
  const deletedMessages = useTranslations("app.completedRoomDeleted");
  const t = useTranslations("app.completedRoomDetail");
  const locale = useLocale();
  if (!room)
    return (
      <main className="h-full overflow-y-auto p-6">
        <div className="mx-auto max-w-3xl space-y-5">
          <Link
            href="/completed-rooms"
            className="inline-flex min-h-11 items-center underline"
          >
            {t("backToList")}
          </Link>
          {loading ? (
            <p role="status">{t("loading")}</p>
          ) : deletedAt !== null ? (
            <p role="alert">
              {deletedMessages("message", {
                date: formatDeletedDate(deletedAt, locale),
              })}
            </p>
          ) : (
            <>
              <p role="alert">{error ?? t("loadFailed")}</p>
              {onRetry ? (
                <Button className="min-h-11" onClick={onRetry}>
                  {t("retry")}
                </Button>
              ) : null}
            </>
          )}
          {accountLink ? (
            <div className="border-t pt-6">{accountLink}</div>
          ) : null}
        </div>
      </main>
    );
  const outcome = {
    issue: room.decisions.find((d) => d.phase === 1)?.content ?? null,
    hmw: room.decisions.find((d) => d.phase === 2)?.content ?? null,
    idea: room.decisions.find((d) => d.phase === 3)?.content ?? "",
    ...(room.solo ? { solo: true as const } : {}),
  };
  return (
    <>
      <RoomOutcomeView
        reflection={reflection}
        mockup={mockup}
        canvas={canvas}
        followThrough={followThrough}
        mapAlternatives={mapAlternatives}
        nextSteps={nextSteps}
        authorized
        outcome={outcome}
        additionalNavigation={
          <Link
            href="/completed-rooms"
            className="inline-flex min-h-10 items-center rounded-lg px-2 text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            {t("backToList")}
          </Link>
        }
        recordInfo={
          <section
            aria-label={t("recordTitle")}
            className="mt-8 border-t border-border pt-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{t("recordTitle")}</h2>
              <span className="text-xs text-muted-foreground">
                {t("timeZone")}
              </span>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-4">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">
                  {t("completedAt")}
                </dt>
                <dd className="mt-1 text-sm font-medium tabular-nums">
                  {formatCompactCompletedDate(room.completedAt)}
                </dd>
              </div>

              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">
                  {t("expiresAt")}
                </dt>
                <dd className="mt-1 text-sm font-medium tabular-nums">
                  {formatCompactCompletedDate(room.expiresAt)}
                </dd>
              </div>
            </dl>

            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded-full bg-muted px-2 py-1">
                {t("readOnly")}
              </span>
              <span>{t("reopenPath")}</span>
            </div>
          </section>
        }
        onOpenFeedback={feedback ? () => feedback.open("app") : undefined}
        feedbackButtonRef={feedbackButtonRef}
        onExportSuccess={feedback?.schedulePrompt}
        onExportFailure={feedback?.cancelPrompt}
        feedbackPrompt={
          feedback ? (
            <FeedbackPrompt
              feedback={feedback}
              returnFocusRef={feedbackButtonRef}
            />
          ) : null
        }
        footer={accountLink}
      >
        <section className="mt-8 space-y-4" aria-label={t("recordLabel")}>
          <Button
            className="min-h-11 w-full justify-between"
            variant="outline"
            aria-expanded={expanded}
            aria-controls="completed-history"
            onClick={onToggle}
          >
            {t("historyToggle")}
            <span aria-hidden="true">{expanded ? "−" : "＋"}</span>
          </Button>
          {expanded ? (
            // 盤面を大きく見せるため、広い画面では本文の幅を越えて画面の幅いっぱいに出す。
            // 左右に 1.5rem ずつ残し、縦のスクロールバーがあっても横にはみ出さない。
            <div
              id="completed-history"
              className="lg:relative lg:left-1/2 lg:w-[calc(100vw-3rem)] lg:-translate-x-1/2"
            >
              {history}
            </div>
          ) : null}
        </section>
      </RoomOutcomeView>
      {feedback ? <FeedbackPanel feedback={feedback} /> : null}
    </>
  );
}
