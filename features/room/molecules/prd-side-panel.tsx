"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useId } from "react";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { boardEventBoundary } from "../logic/board-event-boundary";
import { type PrdView, PrdViewSwitch } from "./prd-view-switch";

/**
 * 盤面の横に並べて開いた PRD。盤面を動かしながら、右で読み書きする。
 * 置き方は依頼文の雛形の欄と同じ（盤面の右に浮かせ、盤面の「全体を表示」はこの欄を避ける）。
 */
export function PrdSidePanel({
  onViewChange,
  onClose,
  children,
}: {
  onViewChange: (view: PrdView) => void;
  /** 横の欄を閉じる。盤面の札は残り、見ている所は動かさない。 */
  onClose: () => void;
  /** 成果の PRD の文書（OutcomePrdView）。 */
  children: ReactNode;
}) {
  const t = useTranslations("app.prdCard");
  const titleId = useId();
  return (
    <aside
      {...boardEventBoundary}
      aria-labelledby={titleId}
      className="pointer-events-auto fixed top-18 right-3 bottom-3 z-40 flex w-[min(440px,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-tool"
    >
      <header className="flex items-center gap-2 border-b border-border py-1 pr-1 pl-4">
        <h2 id={titleId} className="flex-1 text-base font-bold">
          {t("title")}
        </h2>
        <PrdViewSwitch current="side" onChange={onViewChange} />
        <Hint label={t("closeSide")}>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="min-h-11 min-w-11"
            aria-label={t("closeSide")}
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </Button>
        </Hint>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{children}</div>
    </aside>
  );
}
