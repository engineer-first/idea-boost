import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { StatusNotes } from "@/components/ui/status-notes";
import { StatusPage } from "@/components/ui/status-page";

// 無いルームと参加していないルームは、同じ画面にする（在るかどうかを教えない）。
export default function RoomNotFound() {
  const t = useTranslations("app.roomMissing");
  return (
    <StatusPage
      art={<StatusNotes kind="missing" />}
      heading={t("heading")}
      description={t("description")}
    >
      <Button asChild>
        <Link href="/home">{t("home")}</Link>
      </Button>
    </StatusPage>
  );
}
