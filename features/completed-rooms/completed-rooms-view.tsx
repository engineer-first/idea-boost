import Link from "next/link";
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
  return (
    <main className="h-full min-h-0 overflow-y-auto bg-background px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          href="/home"
          className="inline-flex min-h-11 items-center underline underline-offset-4"
        >
          ホームへ
        </Link>
        <header>
          <h1 className="text-3xl font-bold">過去の成果</h1>
          <p className="mt-3 text-base leading-6 text-muted-foreground">
            完了時に参加していたルームと、成果を残して途中退出したルームを見返せます。成果の保存期限は完了から180日間です。
          </p>
          <Button
            className="mt-4 min-h-11"
            variant="outline"
            onClick={onRefresh}
            disabled={loading}
          >
            最新の一覧を取得
          </Button>
        </header>
        <ul className="space-y-4">
          {rooms.map((room) => (
            <li
              key={room.roomId}
              className="min-w-0 rounded-lg border bg-card p-5 sm:p-6"
            >
              <p className="text-xs font-semibold text-muted-foreground">
                採用したアイデア
              </p>
              <h2 className="mt-2 line-clamp-3 whitespace-pre-wrap text-lg font-semibold leading-7 [overflow-wrap:anywhere]">
                {room.idea}
              </h2>
              <dl className="mt-4 grid gap-2 text-base sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">
                    完了日時（日本時間）
                  </dt>
                  <dd>
                    <time dateTime={new Date(room.completedAt).toISOString()}>
                      {formatCompletedDate(room.completedAt, "ja")}
                    </time>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">
                    閲覧期限（日本時間）
                  </dt>
                  <dd>
                    <time dateTime={new Date(room.expiresAt).toISOString()}>
                      {formatCompletedDate(room.expiresAt, "ja")}
                    </time>
                  </dd>
                </div>
              </dl>
              <Link
                href={`/completed-rooms/${room.roomId}`}
                className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-primary px-5 text-base font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                成果を見る
              </Link>
            </li>
          ))}
        </ul>
        {loading && (
          <p role="status" aria-live="polite">
            過去の成果を読み込み中…
          </p>
        )}
        {error && (
          <div className="rounded-lg border border-destructive/40 p-4">
            <p role="alert">{error}</p>
            <Button
              className="mt-3 min-h-11"
              variant="outline"
              onClick={onRetry}
              disabled={loading}
            >
              再取得
            </Button>
          </div>
        )}
        {!loading && !error && rooms.length === 0 && (
          <div className="space-y-2 rounded-lg border bg-muted/30 p-6">
            <p>
              {hasMore
                ? "このページに表示できるルームはありません。続きのルームを確認してください。"
                : "過去の成果はまだありません。"}
            </p>
            {!hasMore && (
              <p className="text-base leading-6 text-muted-foreground">
                完了直後は表示まで時間がかかることがあります。時間をおいて「最新の一覧を取得」をお試しください。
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
            次のルームを表示
          </Button>
        )}
        {accountLink ? (
          <div className="border-t pt-6">{accountLink}</div>
        ) : null}
      </div>
    </main>
  );
}
