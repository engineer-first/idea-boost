import { useTranslations } from "next-intl";
import { Spinner } from "@/components/ui/spinner";

/** 成果から盤面へ入るまでの間。文は出さず、形だけで待っていることを示す。 */
export function OpeningBoardView() {
  const t = useTranslations("app.canvasContinuation");
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background">
      <p role="status" className="flex items-center">
        <Spinner className="size-6 text-muted-foreground" />
        <span className="sr-only">{t("entryPending")}</span>
      </p>
    </div>
  );
}
