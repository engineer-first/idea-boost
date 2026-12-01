import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export type CompletedRoomsUnavailableViewProps = {
  loginHref: string;
};

export function CompletedRoomsUnavailableView({
  loginHref,
}: CompletedRoomsUnavailableViewProps) {
  const t = useTranslations("app.completedRooms");
  return (
    <main className="h-full min-h-0 overflow-y-auto bg-background px-4 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-bold">{t("unavailableTitle")}</h1>
        <p className="mt-4 max-w-prose leading-7">{t("identityError")}</p>
        <Button asChild className="mt-6 min-h-11">
          <Link href={loginHref}>{t("chooseStart")}</Link>
        </Button>
        <p className="mt-6 text-base text-muted-foreground">
          {t("identityChoiceMessage")}
        </p>
      </div>
    </main>
  );
}
