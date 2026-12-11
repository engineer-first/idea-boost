"use client";

import { Loader2, SquareDashedMousePointer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export type MoveToOutcomeBoardViewProps = {
  pending: boolean;
  /** 入れなかった理由。押したボタンのすぐ下に出す（トーストは出さない）。 */
  message?: string;
  onOpen: () => void;
};

/** 盤面に入らなかった人が読む成果の「盤面を開く」。見出しも説明文も付けず、ボタン 1 つにする。 */
export function MoveToOutcomeBoardView({
  pending,
  message,
  onOpen,
}: MoveToOutcomeBoardViewProps) {
  const t = useTranslations("app.canvasContinuation");
  return (
    <div>
      <Button
        type="button"
        className="min-h-11"
        aria-busy={pending || undefined}
        disabled={pending}
        onClick={onOpen}
      >
        {pending ? (
          <Loader2 aria-hidden="true" className="animate-spin" />
        ) : (
          <SquareDashedMousePointer aria-hidden="true" />
        )}
        {t("openBoard")}
      </Button>
      {pending ? (
        // ボタンのスピナーで見せ、読み上げにだけ文で伝える。
        <p role="status" className="sr-only">
          {t("entryPending")}
        </p>
      ) : message ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}
