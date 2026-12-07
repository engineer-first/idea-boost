"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { cardClass, fieldClass } from "./follow-through-card";

/** Claude で新しい会話を、始める一文を入れて開く。 */
export function claudeStartUrl(prompt: string): string {
  return `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;
}

/**
 * 自分の Claude から Idea Boost につなぎ、この成果の PRD を書いてもらう案内。
 * つなぐ URL をコピーしてカスタムコネクタに足し、この成果から始める一文を入れて Claude を開く。
 */
export function PrdConnectorGuide({
  url,
  roomId,
  signInRequired = false,
  onSignIn,
}: {
  url: string;
  roomId: string;
  /** ゲストのとき。つなぐ前に Google でログインしてもらい、ログイン後はこの段へ戻る。 */
  signInRequired?: boolean;
  onSignIn?: () => Promise<void>;
}) {
  const t = useTranslations("app.outcomePrd.connector");
  const headingId = useId();
  const urlId = useId();
  const [copy, setCopy] = useState<"idle" | "success" | "failed">("idle");
  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(url);
      setCopy("success");
    } catch {
      setCopy("failed");
    }
  }
  return (
    <section aria-labelledby={headingId} className={cardClass}>
      <h3 id={headingId} className="text-base font-bold">
        {t("title")}
      </h3>
      <p className="mt-1 text-base leading-7">{t("lead")}</p>
      {signInRequired ? (
        <>
          <p className="mt-2 text-base leading-7">{t("signInLead")}</p>
          {onSignIn ? (
            <form action={onSignIn} className="mt-4">
              <Button type="submit" className="min-h-11">
                {t("signIn")}
              </Button>
            </form>
          ) : null}
        </>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3">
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
          </div>
          <details className="mt-4">
            <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold">
              {t("setupTitle")}
            </summary>
            <ol className="mt-2 list-decimal space-y-2 pl-6 text-base leading-7">
              <li>{t("step1")}</li>
              <li>{t("step2")}</li>
              <li>{t("step3")}</li>
            </ol>
            <label htmlFor={urlId} className="mt-4 block text-sm font-semibold">
              {t("urlLabel")}
            </label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <input
                id={urlId}
                readOnly
                value={url}
                className={`${fieldClass} flex-1 font-mono text-sm`}
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => void copyUrl()}
              >
                <Copy aria-hidden="true" />
                {t("copy")}
              </Button>
            </div>
            <p role="status" className="mt-2 text-sm text-muted-foreground">
              {copy === "success" ? (
                <span className="inline-flex items-center gap-1">
                  <Check aria-hidden="true" className="size-4" />
                  {t("copied")}
                </span>
              ) : copy === "failed" ? (
                t("copyFailed")
              ) : null}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">{t("note")}</p>
          </details>
        </>
      )}
    </section>
  );
}
