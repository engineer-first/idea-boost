"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

// 1 人で見るデモで、開始待ち（招待・QR・スタート）の代わりに盤面が出るまで見せる。
export function SoloDemoStarting() {
  const t = useTranslations("app.demoRoom");
  return (
    <p
      role="status"
      className="flex h-full items-center justify-center gap-2 text-base text-muted-foreground"
    >
      <Loader2
        aria-hidden="true"
        className="size-5 animate-spin motion-reduce:animate-none"
      />
      {t("starting")}
    </p>
  );
}
