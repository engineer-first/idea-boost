"use client";

import { useTranslations } from "next-intl";

// 展示のデモで、用意した中身だと伝える小さな印。
export function DemoSampleMark() {
  const t = useTranslations("app.demoRoom");
  return (
    <span className="inline-block shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
      {t("badge")}
    </span>
  );
}
