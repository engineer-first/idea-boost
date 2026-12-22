import { useTranslations } from "next-intl";
import { StatusNotes } from "@/components/ui/status-notes";

/**
 * 成果から盤面へ入るまでの間。文は出さず、形だけで待っていることを示す。
 * 短い待ちでちらつかないよう、絵は 0.3 秒たってから出す（地は最初から出す）。
 * 移る前（ルームの盤面）と移る先（成果の盤面）のあいだに別の形の画面を挟まないよう、
 * 上の帯ごと画面いっぱいを盤面の地の色で覆う。
 */
export function OpeningBoardView() {
  const t = useTranslations("app.canvasContinuation");
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-board-ground">
      <p
        role="status"
        className="animate-in fade-in fill-mode-both delay-300 duration-200"
      >
        <StatusNotes kind="waiting" wordless />
        <span className="sr-only">{t("entryPending")}</span>
      </p>
    </div>
  );
}
