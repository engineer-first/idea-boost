import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { CompletedRoomSummary } from "@/contracts/completed-rooms";
import { formatCompletedDate } from "./completed-rooms-content";
export type CompletedRoomsViewProps = {
  accountLink?: ReactNode;
  rooms: CompletedRoomSummary[];
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  onRefresh: () => void;
  onRetry: () => void;
  onMore: () => void;
};
export function CompletedRoomsView({
  rooms,
  accountLink,
  loading,
  error,
  hasMore,
  onRefresh,
  onRetry,
  onMore,
}: CompletedRoomsViewProps) {
  const t = useTranslations("app.completedRooms");
  const locale = useLocale();
  return (
    <main className="h-full min-h-0 overflow-y-auto bg-background px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          href="/home"
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          {t("home")}
        </Link>
        <header>
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p className="mt-3 text-pretty text-base leading-6 text-muted-foreground [word-break:auto-phrase]">
            {t("description")}
          </p>
          <Button
            className="mt-4 min-h-11"
            variant="outline"
            onClick={onRefresh}
            disabled={loading}
          >
            {t("refresh")}
          </Button>
        </header>
        <ul className="space-y-4">
          {rooms.map((room) => (
            <li
              key={room.roomId}
              className="min-w-0 rounded-lg border bg-card p-5 sm:p-6"
            >
              <p className="text-xs font-semibold text-muted-foreground">
                {t("adoptedIdea")}
              </p>
              <h2 className="mt-2 line-clamp-3 whitespace-pre-wrap text-pretty text-lg font-semibold leading-7 [overflow-wrap:anywhere] [word-break:auto-phrase]">
                {room.idea}
              </h2>
              <dl className="mt-4 grid gap-2 text-base sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">{t("completedAt")}</dt>
                  <dd>
                    <time dateTime={new Date(room.completedAt).toISOString()}>
                      {formatCompletedDate(room.completedAt, locale)}
                    </time>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{t("expiresAt")}</dt>
                  <dd>
                    <time dateTime={new Date(room.expiresAt).toISOString()}>
                      {formatCompletedDate(room.expiresAt, locale)}
                    </time>
                  </dd>
                </div>
              </dl>
              <Link
                href={`/completed-rooms/${room.roomId}`}
                className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 text-base font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {t("open")}
              </Link>
            </li>
          ))}
        </ul>
        {loading && (
          <p role="status" aria-live="polite">
            {t("loading")}
          </p>
        )}
        {error && (
          <div className="rounded-lg border border-destructive/40 p-4">
            <p role="alert">{error}</p>
            <Button
              className="mt-3 min-h-11"
              variant="secondary"
              onClick={onRetry}
              disabled={loading}
            >
              {t("retry")}
            </Button>
          </div>
        )}
        {!loading && !error && rooms.length === 0 && (
          <div className="space-y-2 rounded-lg border bg-muted/30 p-6">
            <p>{hasMore ? t("emptyMore") : t("empty")}</p>
            {!hasMore && (
              <p className="text-base leading-6 text-muted-foreground">
                {t("emptyHint")}
              </p>
            )}
          </div>
        )}
        {hasMore && !error && (
          <Button
            className="min-h-11"
            variant="outline"
            disabled={loading}
            onClick={onMore}
          >
            {t("more")}
          </Button>
        )}
        {accountLink ? (
          <div className="border-t pt-6">{accountLink}</div>
        ) : null}
      </div>
    </main>
  );
}
