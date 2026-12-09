"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { AiConnectButton } from "@/features/ai-connect";
import { cardClass } from "./follow-through-card";

/** Claude で新しい会話を、始める一文を入れて開く。 */
export function claudeStartUrl(prompt: string): string {
  return `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;
}

/**
 * 自分の AI から Idea Boost につなぎ、この成果の PRD を書いてもらう案内。
 * つなぎ方はどの画面とも同じ「自分の AI をつなぐ」ダイアログに任せ、ここではこの成果から始める一手だけを持つ。
 */
export function PrdConnectorGuide({
  roomId,
  signInRequired = false,
}: {
  roomId: string;
  /** ゲストのとき。この成果から始めるリンクは出さず、つなぐダイアログ（Google でログインしてつなぐ）へ案内する。 */
  signInRequired?: boolean;
}) {
  const t = useTranslations("app.outcomePrd.connector");
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={cardClass}>
      <h3 id={headingId} className="text-base font-bold">
        {t("title")}
      </h3>
      <p className="mt-1 text-base leading-7">{t("lead")}</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {signInRequired ? null : (
          <Button asChild className="min-h-11">
            <a
              href={claudeStartUrl(t("prompt", { roomId }))}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("start")}
              <ExternalLink aria-hidden="true" />
            </a>
          </Button>
        )}
        <AiConnectButton from="outcome" variant="inline" />
      </div>
    </section>
  );
}
