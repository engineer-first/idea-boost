// 「自分でカスタム」の画面の template。もとにするプリセットから流れを組み立て、そのまま作る。
// 組み立てる欄は開始待ちと同じ部品なので、作った後も開始待ちで 1 つずつ変えられる。
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { RoomStartChoice } from "@/contracts/room-start-choice";
import type { SavedRoomFlow } from "@/contracts/saved-room-flows";
import {
  FlowSampleSlot,
  RoomCreatingPreview,
  RoomFlowBuilder,
  roomSetupOf,
  SavedRoomFlowBase,
} from "@/features/room";
import { CreateRoomSection } from "@/features/room-lifecycle";
import styles from "./home-flow-view.module.css";

const OPENING_ID = "home-flow-room-opening";

export type HomeFlowViewProps = {
  currentUserId: string;
  base: RoomStartChoice;
  // ホームの「残した流れ」から来たときの、その流れ。
  savedFlow?: SavedRoomFlow;
  // 残した流れから来たのに、消されていた・読めなかったとき。
  savedFlowMissing?: boolean;
  // テーマの例の始まりの番号。ページが開くたびに選ぶ。
  themeStart?: number;
};

export function HomeFlowView({
  currentUserId,
  base,
  savedFlow,
  savedFlowMissing,
  themeStart,
}: HomeFlowViewProps) {
  const t = useTranslations("app.homeFlow");
  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col">
      <div className={styles.page} data-testid="home-flow-view">
        <div className={styles.content}>
          <div className={styles.board}>
            <Link href="/home" className={styles.back}>
              <ArrowLeft aria-hidden className="size-4 shrink-0" />
              {t("back")}
            </Link>
            <header className={styles.header}>
              <h1>{t("title")}</h1>
              <p>{t("lead")}</p>
            </header>
            {savedFlowMissing && (
              <p className={styles.missing}>{t("missing")}</p>
            )}
            {savedFlow && (
              <SavedRoomFlowBase
                currentUserId={currentUserId}
                flow={savedFlow}
              />
            )}
            <FlowSampleSlot className={styles.sample} />
          </div>
          <div className={styles.panel}>
            <CreateRoomSection
              currentUserId={currentUserId}
              themeStart={themeStart}
              variant="custom"
              opening={<RoomCreatingPreview currentUserId={currentUserId} />}
              openingContainerId={OPENING_ID}
              recipePicker={
                <RoomFlowBuilder
                  currentUserId={currentUserId}
                  initial={savedFlow?.setup ?? roomSetupOf(base)}
                />
              }
            />
          </div>
        </div>
      </div>
      {/* 作っている間、作るルームの開始待ちを重ねる。 */}
      <div id={OPENING_ID} />
    </div>
  );
}
