import { useTranslations } from "next-intl";
import { Spinner } from "@/components/ui/spinner";

/**
 * 成果から盤面へ入るまでの間。文は出さず、形だけで待っていることを示す。
 * 移る前（ルームの盤面）と移る先（成果の盤面）のあいだに別の形の画面を挟まないよう、
 * 上の帯ごと画面いっぱいを盤面の地の色で覆う。
 */
export function OpeningBoardView() {
  const t = useTranslations("app.canvasContinuation");
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-canvas">
      <p role="status" className="flex items-center">
        <Spinner className="size-6 text-muted-foreground" />
        <span className="sr-only">{t("entryPending")}</span>
      </p>
    </div>
  );
}
