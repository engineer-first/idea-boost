"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { reportClientError } from "@/lib/client-errors/report-client-error";
import { RouteStatusView } from "./route-status-view";

// error.tsx は Client Component で metadata を書き出せないため、<title> で付ける。
export default function RouteError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  // digest があるのはサーバーで起きた例外で、サーバーの側のログに残っている。
  useEffect(() => {
    if (!error.digest) reportClientError("render", error);
  }, [error]);
  const t = useTranslations("app.routeStatus");
  return (
    <>
      <title>{t("errorTitle")}</title>
      <RouteStatusView kind="error" />
    </>
  );
}
