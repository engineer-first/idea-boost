"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

export type AiNoTrainingNoteProps = {
  /** 盤面の操作欄など狭い所では、短い文だけにして説明への行き先を出さない。 */
  compact?: boolean;
  className?: string;
};

/**
 * Workers AI を呼ぶ操作の近くに置く一言。Cloudflare は Workers AI で処理した入力と出力を
 * AI の学習に使わないと公開している（セキュリティのページの「AI の使い方」に出典）。
 * 利用者自身の AI や外部の AI へ渡す操作には置かない（その先の規約による）。
 */
export function AiNoTrainingNote({
  compact = false,
  className,
}: AiNoTrainingNoteProps) {
  const t = useTranslations("app.aiNoTraining");
  return (
    <p
      className={`inline-flex items-center gap-1 text-xs leading-5 text-muted-foreground ${className ?? ""}`}
    >
      <ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" />
      {compact ? t("short") : t("full")}
      {compact ? null : (
        <Link
          href="/security#ai"
          target="_blank"
          rel="noopener"
          className="ml-1 inline-flex min-h-6 items-center underline underline-offset-2 hover:text-foreground"
        >
          {t("details")}
        </Link>
      )}
    </p>
  );
}
