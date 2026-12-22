import { ArrowRight, CalendarDays, Trash2 } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { RecentRoom } from "@/contracts/recent-rooms";
import { cn } from "@/lib/utils";
import styles from "./recent-rooms-section.module.css";

export type RecentRoomsSectionViewProps = {
  rooms: RecentRoom[];
  /** 残り日数の基準にする現在時刻。stories で固定する。 */
  now?: number;
  /** 進行中のルームを開いている途中。二重操作を防ぐ。 */
  opening?: boolean;
  loadFailed?: boolean;
  message?: string;
  onOpenActive: (roomId: string) => void;
  onRetry: () => void;
};

const cardClass =
  "flex h-full min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left text-base hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 disabled:border-dashed disabled:border-line-strong disabled:bg-background disabled:text-muted-foreground";

const DAY_MS = 24 * 60 * 60 * 1000;
// 消えるまでの日数は、近づいたルームにだけ出す（2026-12-23 オーナーの決定）。
const EXPIRY_NOTICE_DAYS = 30;

function formatDate(value: number, locale: string): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Tokyo",
  }).format(value);
}

function formatMonthDay(value: number, locale: string): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ja-JP", {
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Tokyo",
  }).format(value);
}

// 1枚を名前と1行の補足に収め、ホームの作成・参加を初期画面から押し出さない。
// 日付は分かるものだけ出す。古い記録で無くても名前と状態のカードとして成り立つ。
function RoomCard({ room, now }: { room: RecentRoom; now: number }) {
  const t = useTranslations("app.home");
  const stamp = useTranslations("app.boardStickyNote");
  const locale = useLocale();
  const daysLeft =
    room.expiresAt === undefined
      ? undefined
      : Math.ceil((room.expiresAt - now) / DAY_MS);
  return (
    <>
      <span className={cn("flex min-w-0 flex-1 flex-col", styles.text)}>
        <span
          className={cn("line-clamp-1 break-all font-medium", styles.name)}
          title={room.label}
        >
          {room.label}
        </span>
        <span
          className={cn(
            "flex flex-wrap items-center gap-x-3 text-sm tabular-nums text-muted-foreground",
            styles.meta,
          )}
        >
          <span className={styles.status}>
            {room.status === "active"
              ? t("active")
              : `${t("completed")}${room.completedAt ? `${locale === "ja" ? "・" : " · "}${formatMonthDay(room.completedAt, locale)}` : ""}`}
          </span>
          {room.createdAt !== undefined && (
            <span
              className={cn("inline-flex items-center gap-1", styles.created)}
              title={t("createdAtTitle", {
                date: formatDate(room.createdAt, locale),
              })}
            >
              <CalendarDays className="size-3.5 shrink-0" aria-hidden />
              {t("createdAt", { date: formatMonthDay(room.createdAt, locale) })}
            </span>
          )}
          {room.expiresAt !== undefined &&
            daysLeft !== undefined &&
            daysLeft <= EXPIRY_NOTICE_DAYS && (
              <span
                className="inline-flex items-center gap-1"
                title={t("expiresAtTitle", {
                  date: formatDate(room.expiresAt, locale),
                })}
              >
                <Trash2 className="size-3.5 shrink-0" aria-hidden />
                <span className="sr-only">{t("autoDeleteRemaining")}</span>
                {daysLeft > 0
                  ? t("expiresInDays", { days: daysLeft })
                  : t("expiresSoon")}
              </span>
            )}
        </span>
      </span>
      <ArrowRight className={cn("size-4 shrink-0", styles.arrow)} aria-hidden />
      {/* PC の幅の付箋にだけ押す、盤面と同じ決定のはんこ。状態は「完了」の文字で読めるので読ませない。 */}
      {room.status === "completed" && (
        <span aria-hidden className={styles.stamp}>
          {stamp("decision")}
        </span>
      )}
    </>
  );
}

// 最近のルームを読んでいる間の場所取り。PC の幅では一覧が盤面の下に入るので、届いたときに
// 盤面を動かさない。狭い幅では場所を取らない。
export function RecentRoomsPlaceholder() {
  return <div aria-hidden data-loading className={styles.placeholder} />;
}

// 本人が最近参加したルームの一覧。進行中を先に、完了は成果の閲覧へ進む。
// 完了ルームの全件はホームの「過去の成果を見る」から開くので、ここに同じ行き先のリンクを重ねない。
export function RecentRoomsSectionView({
  rooms,
  now = Date.now(),
  opening = false,
  loadFailed = false,
  message,
  onOpenActive,
  onRetry,
}: RecentRoomsSectionViewProps) {
  const t = useTranslations("app.home");
  return (
    <section
      aria-labelledby="recent-rooms-heading"
      // PC幅では見出しとカードを横に並べ、作成・参加を初期画面から押し出さない。
      // 一番外側の枠は持たない。ルーム 1 件ずつのカードの枠だけで分ける（2026-12-11 オーナーの指摘）。
      className={cn(
        "flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4",
        styles.section,
      )}
    >
      <h2
        id="recent-rooms-heading"
        className={cn("shrink-0 text-base font-semibold", styles.heading)}
      >
        {t("recent")}
      </h2>
      {loadFailed ? (
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p role="status" className="text-base text-muted-foreground">
            {t("loadFailed")}
          </p>
          <Button variant="outline" className="min-h-11" onClick={onRetry}>
            {t("retry")}
          </Button>
        </div>
      ) : (
        <ul
          className={cn(
            "grid min-w-0 flex-1 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]",
            styles.list,
          )}
        >
          {rooms.map((room) => (
            <li key={room.roomId} className="flex">
              {room.status === "active" ? (
                <button
                  type="button"
                  className={cn(cardClass, styles.card)}
                  data-status={room.status}
                  disabled={opening}
                  onClick={() => onOpenActive(room.roomId)}
                >
                  <RoomCard room={room} now={now} />
                </button>
              ) : (
                <Link
                  href={`/completed-rooms/${room.roomId}`}
                  className={cn(cardClass, styles.card)}
                  data-status={room.status}
                >
                  <RoomCard room={room} now={now} />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {message && (
        <p role="status" className="text-base leading-relaxed sm:basis-full">
          {message}
        </p>
      )}
    </section>
  );
}
