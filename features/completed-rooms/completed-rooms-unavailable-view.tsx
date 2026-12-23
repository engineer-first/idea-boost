import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { StatusPage } from "@/components/ui/status-page";

export type CompletedRoomsUnavailableViewProps = {
  loginHref: string;
};

export function CompletedRoomsUnavailableView({
  loginHref,
}: CompletedRoomsUnavailableViewProps) {
  const t = useTranslations("app.completedRooms");
  return (
    <StatusPage
      heading={t("unavailableTitle")}
      description={t("identityChoiceMessage")}
    >
      <Button asChild>
        <Link href={loginHref}>{t("chooseStart")}</Link>
      </Button>
    </StatusPage>
  );
}
