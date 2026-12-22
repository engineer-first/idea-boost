import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { StatusNotes } from "@/components/ui/status-notes";
import { StatusPage } from "@/components/ui/status-page";
import type { InviteStatusKind } from "../logic/invite-copy";

export type InviteStatusViewProps =
  | { kind: "unavailable"; retryHref: string }
  | { kind: Exclude<InviteStatusKind, "unavailable"> };

export function InviteStatusView(props: InviteStatusViewProps) {
  const t = useTranslations("app.invite");
  const key = props.kind === "not_found" ? "notFound" : props.kind;
  const translate = t as (key: string) => string;
  const heading = translate(`${key}Heading`);
  const description = translate(`${key}Description`);
  const unavailable = props.kind === "unavailable";
  // 絵を出すのは、開こうとしたルームや招待が無いときだけ。読めなかった・締め切っているは「無い」ではない。
  const missing = !unavailable && props.kind !== "locked";
  return (
    <StatusPage
      art={missing ? <StatusNotes kind="missing" /> : undefined}
      heading={heading}
      description={description}
    >
      {unavailable && (
        <Button asChild>
          {/* フルリロードで同じ招待URLをサーバーに再照会する。 */}
          <a href={props.retryHref}>{t("retry")}</a>
        </Button>
      )}
      <Button asChild variant={unavailable ? "ghost" : "outline"}>
        <Link href="/home">{t("home")}</Link>
      </Button>
    </StatusPage>
  );
}
