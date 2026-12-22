import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { StatusNotes } from "@/components/ui/status-notes";
import { StatusPage } from "@/components/ui/status-page";
import { HistoryBackButton } from "./history-back-button";
import type { RouteStatusKind } from "./route-status-copy";

// 404・表示失敗の受け皿。検索から中身のない画面に見えないよう、
// 自動では移動させず、利用者が戻り先を選ぶ（#993）。
export function RouteStatusView({ kind }: { kind: RouteStatusKind }) {
  const t = useTranslations("app.routeStatus");
  const heading = t(kind === "not_found" ? "notFoundHeading" : "errorHeading");
  const description = t(
    kind === "not_found" ? "notFoundDescription" : "errorDescription",
  );
  return (
    <StatusPage
      art={kind === "not_found" ? <StatusNotes kind="missing" /> : undefined}
      heading={heading}
      description={description}
    >
      <Button asChild>
        {/* global-error は Next のルーターの外でも描くため、通常のリンクで全体を読み直す。 */}
        <a href="/">{t("top")}</a>
      </Button>
      <HistoryBackButton label={t("back")} />
    </StatusPage>
  );
}
