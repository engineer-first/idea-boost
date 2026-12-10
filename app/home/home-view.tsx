// ホーム画面の template（アトミックデザイン: pages 層は使わない）。
// Server Action や認証は app/home/page.tsx の責務。
// アプリ名 Idea Boost は root layout の AppHeader のみが担う。
//
// UX: 作成を主役にし、招待コードによる参加をすぐ下の段で小さく案内する。成果の一覧へのリンクは
// 右下でいちばん目立たないよう、補足の文字にする。

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type AccountLinkResult, AccountLinkSection } from "@/features/auth";
import {
  RoomRecipePicker,
  RoomStartChoiceProvider,
  RoomStartSample,
  SavedRoomFlows,
} from "@/features/room";
import {
  CreateRoomSection,
  JoinRoomSection,
  RecentRoomsSection,
  ReturnRoomSection,
} from "@/features/room-lifecycle";
import { HomeErrorAlert } from "./home-error-alert";
import { HomeNotice } from "./home-notice";
import { HomeScrollArea } from "./home-scroll-area";
import styles from "./home-view.module.css";

export type HomeViewProps = {
  error?: string;
  currentUserId: string;
  accountLinkStatus: "guest" | "linked";
  accountLinkResult?: AccountLinkResult;
  notice?: "removed";
};

export function HomeView({
  error,
  currentUserId,
  accountLinkStatus,
  accountLinkResult,
  notice,
}: HomeViewProps) {
  const t = useTranslations("app.home");
  const notifications = useTranslations("app.notifications");
  return (
    <HomeScrollArea className={styles.home}>
      <div aria-hidden className={styles.art} />
      <div className={styles.content}>
        {/* 見出しの一言と説明はLPで伝わるので画面には出さず、読み上げ用の見出しだけ残す。 */}
        <h1 className="sr-only">{t("title")}</h1>
        {error ? <HomeErrorAlert message={error} /> : null}
        {notice === "removed" ? (
          <HomeNotice message={notifications("removedFromRoom")} />
        ) : null}
        {accountLinkStatus === "linked" ? (
          // アカウントの参加の記録から出す。端末の「直前のルーム」はこの一覧の先頭と重なるので出さない。
          <RecentRoomsSection currentUserId={currentUserId} />
        ) : (
          <ReturnRoomSection currentUserId={currentUserId} />
        )}
        {/* 選ぶ所と右の付箋の絵が、同じ選んだ流れを見る。 */}
        <RoomStartChoiceProvider>
          <CreateRoomSection
            currentUserId={currentUserId}
            recipePicker={
              <RoomRecipePicker
                name="recipe"
                customHref="/home/flow"
                savedFlows={
                  <SavedRoomFlows
                    currentUserId={currentUserId}
                    href="/home/flow"
                  />
                }
              />
            }
            sample={<RoomStartSample />}
          />
        </RoomStartChoiceProvider>
        <JoinRoomSection />
        <nav aria-label={t("historyAria")} className={styles.history}>
          <Link
            href="/completed-rooms"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span className="underline underline-offset-4">{t("history")}</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden />
          </Link>
        </nav>
        {/* 連携済みの人には困りごとが無いので、案内を出さない。連携の結果だけは知らせる。 */}
        {accountLinkStatus === "guest" || accountLinkResult ? (
          <AccountLinkSection
            status={accountLinkStatus}
            next="/home"
            result={accountLinkResult}
          />
        ) : null}
      </div>
    </HomeScrollArea>
  );
}
