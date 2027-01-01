"use client";

import "./globals.css";
import { NextIntlClientProvider } from "next-intl";
import { useEffect } from "react";
import { reportClientError } from "@/lib/client-errors/report-client-error";
import { routeStatusCopy, routeStatusMessagesJa } from "./route-status-copy";
import { RouteStatusView } from "./route-status-view";

// 共通レイアウト自体が失敗したときの受け皿。レイアウトの代わりに文書全体を描く。
export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  // digest があるのはサーバーで起きた例外で、サーバーの側のログに残っている。
  useEffect(() => {
    if (!error.digest) reportClientError("render", error);
  }, [error]);
  return (
    <html lang="ja" className="h-full overflow-hidden antialiased">
      <body className="flex h-full flex-col overflow-hidden">
        <title>{routeStatusCopy.error.title}</title>
        <meta name="robots" content="noindex" />
        <NextIntlClientProvider
          locale="ja"
          messages={{ app: { routeStatus: routeStatusMessagesJa } }}
        >
          <RouteStatusView kind="error" />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
