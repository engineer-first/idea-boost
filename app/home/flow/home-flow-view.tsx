// 「自分でカスタム」の画面の template。もとにするプリセットから流れを組み立て、そのまま作る。
// 組み立てる欄は開始待ちと同じ部品なので、作った後も開始待ちで 1 つずつ変えられる。
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { RoomStartChoice } from "@/contracts/room-recipes";
import { RoomSetupBuilder, roomSetupOf } from "@/features/room";
import { CreateRoomSection } from "@/features/room-lifecycle";
import styles from "./home-flow-view.module.css";

export type HomeFlowViewProps = {
  currentUserId: string;
  base: RoomStartChoice;
  initialName?: string;
};

export function HomeFlowView({
  currentUserId,
  base,
  initialName,
}: HomeFlowViewProps) {
  const t = useTranslations("app.homeFlow");
  return (
    <div className={styles.page} data-testid="home-flow-view">
      <div className={styles.content}>
        <Link href="/home" className={styles.back}>
          <ArrowLeft aria-hidden className="size-4 shrink-0" />
          {t("back")}
        </Link>
        <header className={styles.header}>
          <h1>{t("title")}</h1>
          <p>{t("lead")}</p>
        </header>
        <CreateRoomSection
          currentUserId={currentUserId}
          variant="custom"
          initialName={initialName}
          recipePicker={
            <RoomSetupBuilder
              name="setup"
              initial={roomSetupOf(base)}
              className={styles.builder}
            />
          }
        />
      </div>
    </div>
  );
}
