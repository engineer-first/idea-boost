import { useTranslations } from "next-intl";
import type { Ref } from "react";
import { Button } from "@/components/ui/button";
import type { AccountLinkResult } from "@/contracts/account-link";

export type AccountLinkSectionViewProps = {
  status: "guest" | "linked";
  layout?: "section" | "inline";
  result?: AccountLinkResult;
  resultRef?: Ref<HTMLParagraphElement>;
  pending?: boolean;
  action: () => void | Promise<void>;
};

export function AccountLinkSectionView({
  status,
  layout = "section",
  result,
  resultRef,
  pending = false,
  action,
}: AccountLinkSectionViewProps) {
  const t = useTranslations("app.accountLink");
  if (layout === "inline") {
    return (
      <section
        aria-label={t("region")}
        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
      >
        {result === "already_linked" ? null : status === "guest" ? (
          <>
            <span className="text-muted-foreground">{t("inlineLead")}</span>
            <form action={action}>
              <Button
                type="submit"
                variant="link"
                size="sm"
                disabled={pending}
                className="h-auto min-h-10 px-1 py-1 text-sm"
              >
                {pending ? t("pending") : t("inlineLinkButton")}
              </Button>
            </form>
          </>
        ) : result !== "linked" ? (
          <p className="text-muted-foreground">{t("linkedNotice")}</p>
        ) : null}

        {result ? (
          <p
            ref={resultRef}
            role="status"
            tabIndex={-1}
            className="w-full text-sm text-muted-foreground focus:outline-none"
          >
            {t(`result.${result}`)}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section aria-label={t("region")} className="grid gap-2 text-base">
      {result === "already_linked" ? null : status === "guest" ? (
        <>
          <form action={action}>
            <Button
              type="submit"
              variant="outline"
              size="sm"
              disabled={pending}
              className="h-auto max-w-full whitespace-normal py-2 text-left"
            >
              {pending ? t("pending") : t("linkButton")}
            </Button>
          </form>
          <p className="text-muted-foreground">{t("guestNotice")}</p>
        </>
      ) : result !== "linked" ? (
        <p className="text-muted-foreground">{t("linkedNotice")}</p>
      ) : null}

      {result ? (
        <p
          ref={resultRef}
          role="status"
          tabIndex={-1}
          className="focus:outline-none"
        >
          {t(`result.${result}`)}
        </p>
      ) : null}
    </section>
  );
}
