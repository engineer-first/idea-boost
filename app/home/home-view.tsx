// ホーム画面の template（アトミックデザイン: pages 層は使わない）。
// Server Action や認証は app/home/page.tsx の責務。
// アプリ名 Idea Boost は root layout の AppHeader のみが担う。
//
// UX: 最近のルームの帯の下を左右に分け、左に盤面の見本（見る物）を大きく、右に見出し・テーマ・
// 作成・カスタマイズ（操作）を置く（2026-12-11 オーナーの決定）。人は右に結論があると思って見る。
// 招待された方の参加は作成の下で小さく。カスタマイズの一覧は盤面と作成の下に全幅で開き、
// ステップの並びを横長に読ませる。成果の一覧へのリンクは画面のいちばん下の補足の文字にする。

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

const CUSTOMIZE_PANEL_ID = "home-customize";

export type HomeViewProps = {
  error?: string;
  currentUserId: string;
  accountLinkStatus: "guest" | "linked";
  accountLinkResult?: AccountLinkResult;
  notice?: "removed";
  // テーマの例の始まりの番号。ページが開くたびに選ぶ。
  themeStart?: number;
};

export function HomeView({
  error,
  currentUserId,
  accountLinkStatus,
  accountLinkResult,
  notice,
  themeStart,
}: HomeViewProps) {
  const t = useTranslations("app.home");
  const notifications = useTranslations("app.notifications");
  const demo = useTranslations("app.demoRoom");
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
        {/* 選ぶ所と盤面の絵が、同じ選んだ流れを見る。 */}
        <RoomStartChoiceProvider>
          {/* 読む順は見出しと作成を先にする。PC 幅では盤面を左に置く。 */}
          <div className={styles.split}>
            <div className={styles.side}>
              <CreateRoomSection
                currentUserId={currentUserId}
                themeStart={themeStart}
                recipePicker={
                  <RoomRecipePicker
                    name="recipe"
                    customHref="/home/flow"
                    panelContainerId={CUSTOMIZE_PANEL_ID}
                    savedFlows={
                      <SavedRoomFlows
                        currentUserId={currentUserId}
                        href="/home/flow"
                      />
                    }
                  />
                }
              />
              <JoinRoomSection />
            </div>
            <div className={styles.board}>
              <RoomStartSample />
            </div>
          </div>
          {/* 開いたカスタマイズの一覧。盤面と作成の並びを崩さないよう、その下に全幅で出す。 */}
          <div id={CUSTOMIZE_PANEL_ID} className={styles.customize} />
        </RoomStartChoiceProvider>
        <nav aria-label={t("historyAria")} className={styles.history}>
          <Link
            href="/completed-rooms"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span className="underline underline-offset-4">{t("history")}</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden />
          </Link>
          <Link
            href="/demo"
            className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {demo("entry")}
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
