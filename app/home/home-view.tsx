// ホーム画面の template（アトミックデザイン: pages 層は使わない）。
// Server Action や認証は app/home/page.tsx の責務。
// アプリ名 Idea Boost は root layout の AppHeader のみが担う。
//
// UX: 左に盤面の見本（見る物）を大きく、右に見出し・テーマ・作成・カスタマイズ（操作）を置く
// （2026-12-11 オーナーの決定）。人は右に結論があると思って見る。招待された方の参加は作成の下で小さく。
// PC の幅（1200px 以上）は、画面いっぱいを点々のホワイトボードにし、流れの全体の表・盤面・見出し・
// 作成を箱に入れずに直接置く。最近のルームは盤面の下に付箋で並べ、過去の成果は付箋の束にする。
// カスタマイズの一覧は盤面の上に重ねて開く（2026-12-23 オーナーの決定）。
// それより狭い画面は、最近のルームの帯・盤面・作成を分けて置き、カスタマイズはその下に全幅で開く。

import { ArrowRight, Play } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { type AccountLinkResult, AccountLinkSection } from "@/features/auth";
import {
  OUTCOME_NOTE_COLORS,
  RoomCreatingPreview,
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
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { getPaperShadow } from "@/lib/paper-shadow";
import { HomeErrorAlert } from "./home-error-alert";
import { HomeNotice } from "./home-notice";
import { HomeScrollArea } from "./home-scroll-area";
import styles from "./home-view.module.css";

const CUSTOMIZE_PANEL_ID = "home-customize";
const OPENING_ID = "home-room-opening";

// PC の幅で付箋になる最近のルームの色と影。完了は、開いた盤面で決めたアイデアの付箋と同じ色にする。
// 進行中も同じ黄なので、完了は決定のはんこで見分ける。
const HOME_NOTE_STYLE = {
  "--home-note-active": NOTE_COLOR_STYLES.yellow.backgroundColor,
  "--home-note-completed":
    NOTE_COLOR_STYLES[OUTCOME_NOTE_COLORS.idea].backgroundColor,
  "--home-note-shadow": getPaperShadow("home-room"),
  "--home-note-shadow-lifted": getPaperShadow("home-room", { isLifted: true }),
} as CSSProperties;
// 過去の成果の入口に重ねる付箋の色。いちばん手前を、開いた先の一覧と同じアイデアの色にする。
const PAST_NOTES = [
  NOTE_COLOR_STYLES.cyan,
  NOTE_COLOR_STYLES.pink,
  NOTE_COLOR_STYLES[OUTCOME_NOTE_COLORS.idea],
];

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
    <div className="relative flex h-full min-h-0 flex-1 flex-col">
      <HomeScrollArea className={styles.home}>
        <div aria-hidden className={styles.art} />
        <div className={styles.content} style={HOME_NOTE_STYLE}>
          {/* 見出しの一言と説明はLPで伝わるので画面には出さず、読み上げ用の見出しだけ残す。 */}
          <h1 className="sr-only">{t("title")}</h1>
          <div className={styles.alerts}>
            {error ? <HomeErrorAlert message={error} /> : null}
            {notice === "removed" ? (
              <HomeNotice message={notifications("removedFromRoom")} />
            ) : null}
          </div>
          <div className={styles.rooms}>
            {accountLinkStatus === "linked" ? (
              // アカウントの参加の記録から出す。端末の「直前のルーム」はこの一覧の先頭と重なるので出さない。
              <RecentRoomsSection currentUserId={currentUserId} />
            ) : (
              <ReturnRoomSection currentUserId={currentUserId} />
            )}
          </div>
          {/* 選ぶ所と盤面の絵が、同じ選んだ流れを見る。 */}
          <RoomStartChoiceProvider>
            {/* 読む順は見出しと作成を先にする。PC 幅では盤面を左に置く。 */}
            <div className={styles.split}>
              <div className={styles.side}>
                <CreateRoomSection
                  currentUserId={currentUserId}
                  themeStart={themeStart}
                  opening={
                    <RoomCreatingPreview currentUserId={currentUserId} />
                  }
                  openingContainerId={OPENING_ID}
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
            <Link href="/completed-rooms" className={styles.past}>
              <span aria-hidden className={styles.pile}>
                {PAST_NOTES.map(({ backgroundColor }) => (
                  <span key={backgroundColor} style={{ backgroundColor }} />
                ))}
              </span>
              <span className={styles.pastLabel}>{t("history")}</span>
              <ArrowRight className="size-4 shrink-0" aria-hidden />
            </Link>
            <Link href="/demo" className={styles.demo}>
              <Play className={styles.demoIcon} aria-hidden />
              <span className={styles.demoLabel}>{demo("entry")}</span>
            </Link>
          </nav>
          {/* 連携済みの人には困りごとが無いので、案内を出さない。連携の結果だけは知らせる。 */}
          {accountLinkStatus === "guest" || accountLinkResult ? (
            <div className={styles.account}>
              <AccountLinkSection
                status={accountLinkStatus}
                next="/home"
                result={accountLinkResult}
              />
            </div>
          ) : null}
        </div>
      </HomeScrollArea>
      {/* 作っている間、作るルームの開始待ちをホームに重ねる。 */}
      <div id={OPENING_ID} />
    </div>
  );
}
