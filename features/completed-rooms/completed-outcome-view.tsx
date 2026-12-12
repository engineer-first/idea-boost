"use client";
import { History } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { CompletedRoom } from "@/contracts/completed-rooms";
import type { NextStep } from "@/contracts/outcome-follow-through";
import {
  type OutcomeMapAlternativesState,
  RoomOutcomeView,
} from "@/features/room";
import { formatDeletedDate } from "./completed-rooms-content";

export type CompletedOutcomeViewProps = {
  room: CompletedRoom | null;
  loading: boolean;
  error: string | null;
  // 管理者が消した成果を開いたときの、消した日時。再取得しても戻らないので再取得を出さない。
  deletedAt?: number | null;
  /** まとめマップの、ほかに出た案の枝。 */
  mapAlternatives?: OutcomeMapAlternativesState;
  /** 決めた次の一歩。成果の「テキストを保存」「成果をコピー」の文に入れる。 */
  nextSteps?: readonly NextStep[];
  /** 「盤面を開く」（app/ が room-lifecycle の部品を差し込む）。 */
  openBoard?: ReactNode;
  /** 検討の経緯を全面に重ねて開く面。 */
  history?: ReactNode;
  onOpenHistory?: () => void;
  // 期限切れ・本人でないなど、取り直しても結果が変わらない失敗では渡さず、再取得を出さない。
  onRetry?: () => void;
};

/**
 * 盤面に入らない・入れない人が読む成果。決めた 3 件の札・まとめマップ・持って帰る（保存・共有）と、
 * 検討の経緯を全面で開く入口、「盤面を開く」だけを出す。ほかの道具は盤面で使う。
 */
export function CompletedOutcomeView({
  room,
  loading,
  error,
  deletedAt = null,
  mapAlternatives,
  nextSteps,
  openBoard,
  history,
  onOpenHistory,
  onRetry,
}: CompletedOutcomeViewProps) {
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
    <RoomOutcomeView
      mapAlternatives={mapAlternatives}
      nextSteps={nextSteps}
      nextStepsHint={false}
      authorized
      outcome={outcome}
      // この画面で次にすることは盤面へ移ることなので、見出しの横に置く。
      headerAction={openBoard}
      additionalNavigation={
        <Link
          href="/completed-rooms"
          className="inline-flex min-h-10 items-center rounded-lg px-2 text-sm font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >
          {t("backToList")}
        </Link>
      }
    >
      {onOpenHistory && room.scenes.length > 0 ? (
        <div className="mt-8">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={onOpenHistory}
          >
            <History aria-hidden="true" />
            {t("historyToggle")}
          </Button>
        </div>
      ) : null}
      {history}
    </RoomOutcomeView>
  );
}
