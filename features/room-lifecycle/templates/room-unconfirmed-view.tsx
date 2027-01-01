import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { StatusPage } from "@/components/ui/status-page";

export type RoomUnconfirmedViewProps = { retryHref: string };

/** ルームを開いたが、完了したか・入れるかを今は確かめられないとき。同じ URL をもう一度読み込ませる。 */
export function RoomUnconfirmedView({ retryHref }: RoomUnconfirmedViewProps) {
  const t = useTranslations("app");
  return (
    <StatusPage
      heading={t("invite.unavailableHeading")}
      description={t("invite.unavailableDescription")}
    >
      <Button asChild>
        {/* フルリロードで、同じルームをサーバーに確かめ直す。 */}
        <a href={retryHref}>{t("home.retry")}</a>
      </Button>
      <Button asChild variant="ghost">
        <Link href="/home">{t("invite.home")}</Link>
      </Button>
    </StatusPage>
  );
}
