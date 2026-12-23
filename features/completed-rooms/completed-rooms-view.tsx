import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { CSSProperties, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { CompletedRoomSummary } from "@/contracts/completed-rooms";
import { DecidedIdeaNote } from "@/features/room";
import { getPaperShadow } from "@/lib/paper-shadow";
import { formatCompletedDate } from "./completed-rooms-content";
import styles from "./completed-rooms-view.module.css";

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
      <div className="mx-auto max-w-[1080px] space-y-6">
        <Link
          href="/home"
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          {t("home")}
        </Link>
        <header className={styles.header}>
          <h1 className="text-3xl font-bold">{t("title")}</h1>
          <p
            className={`${styles.description} max-w-3xl text-pretty text-base leading-6 text-muted-foreground [word-break:auto-phrase]`}
          >
            {t("description")}
          </p>
          <Button
            className="min-h-11"
            variant="outline"
            onClick={onRefresh}
            disabled={loading}
          >
            {t("refresh")}
          </Button>
        </header>
        {rooms.length > 0 && (
          <ul className={styles.list}>
            {rooms.map((room) => (
              <li key={room.roomId} className={styles.card}>
                <DecidedIdeaNote
                  noteId={room.roomId}
                  className={styles.note}
                  style={
                    {
                      "--note-shadow-lifted": getPaperShadow(room.roomId, {
                        isLifted: true,
                      }),
                    } as CSSProperties
                  }
                >
                  {room.theme && (
                    <p className="mb-2 truncate text-sm">{room.theme}</p>
                  )}
                  <p className="text-xs font-semibold">{t("adoptedIdea")}</p>
                  <h2 className="mt-1 line-clamp-5 whitespace-pre-wrap text-pretty text-xl font-bold leading-[1.5] [overflow-wrap:anywhere] [word-break:auto-phrase]">
                    {room.idea}
                  </h2>
                  <dl className="mt-auto space-y-0.5 pt-4 text-sm">
                    <div className="flex flex-wrap gap-x-2">
                      <dt>{t("completedAt")}</dt>
                      <dd>
                        <time
                          dateTime={new Date(room.completedAt).toISOString()}
                        >
                          {formatCompletedDate(room.completedAt, locale)}
                        </time>
                      </dd>
                    </div>
                    <div className="flex flex-wrap gap-x-2">
                      <dt>{t("expiresAt")}</dt>
                      <dd>
                        <time dateTime={new Date(room.expiresAt).toISOString()}>
                          {formatCompletedDate(room.expiresAt, locale)}
                        </time>
                      </dd>
                    </div>
                  </dl>
                  <Link
                    href={`/completed-rooms/${room.roomId}`}
                    className={`${styles.open} mt-1 inline-flex min-h-11 items-center self-start text-base font-semibold underline underline-offset-4`}
                  >
                    {t("open")}
                  </Link>
                </DecidedIdeaNote>
              </li>
            ))}
          </ul>
        )}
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
          <div className="space-y-2 rounded-lg bg-muted p-6">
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
