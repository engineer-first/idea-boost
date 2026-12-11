"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NEXT_PATH_KEYS, type NextPathKey } from "../logic/outcome-rim";
import { NEXT_PATH_ICONS } from "./outcome-rim";

export type OutcomeBreakDialogProps = {
  open: boolean;
  /** 決まったアイデア。 */
  idea: string;
  /** ほかの人がもう始めた道。小さな見本を添える。 */
  started: { mockup: boolean; prd: boolean };
  onSelect: (key: NextPathKey) => void;
  /** × ・Escape・「盤面を見る」。成果の盤面に戻る。 */
  onClose: () => void;
};

/**
 * 完了して成果の盤面に着いた人に、その人の最初の 1 回だけ出す一区切りの 1 枚。
 * 閉じた後も同じ次の道が、台紙のそばの札に残る。
 */
export function OutcomeBreakDialog({
  open,
  idea,
  started,
  onSelect,
  onClose,
}: OutcomeBreakDialogProps) {
  const t = useTranslations("app.outcomeBreak");
  const tPath = useTranslations("app.boardMinimap.nextPath");
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="max-w-2xl gap-6 px-6 py-10 sm:px-10"
      >
        <DialogHeader className="items-center">
          <DialogTitle className="text-center text-5xl font-black tracking-wide">
            {t("title")}
          </DialogTitle>
        </DialogHeader>
        <p className="flex items-center justify-center gap-2 text-center text-xl font-bold">
          {idea}
          <span className="grid size-9 shrink-0 -rotate-12 place-items-center rounded-full border-2 border-state-decided bg-background text-xs font-extrabold text-state-decided-text">
            {t("decided")}
          </span>
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {NEXT_PATH_KEYS.map((key) => {
            const Icon = NEXT_PATH_ICONS[key];
            const thumb = key !== "take" && started[key];
            return (
              <button
                key={key}
                type="button"
                data-next-path={key}
                className="relative flex items-center gap-3 rounded-lg border border-line-strong bg-background px-5 py-4 text-base font-bold text-foreground hover:border-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-ring sm:min-h-28 sm:flex-col sm:justify-center"
                onClick={() => onSelect(key)}
              >
                <Icon
                  aria-hidden="true"
                  className="size-8 shrink-0 text-primary"
                />
                {tPath(key)}
                {thumb ? (
                  <span
                    data-path-thumb={key}
                    className="absolute top-2 right-2 h-9 w-7 overflow-hidden rounded border border-line-strong bg-background"
                  >
                    {key === "prd" ? (
                      <span
                        aria-hidden="true"
                        className="flex flex-col gap-1 px-1 pt-1.5"
                      >
                        <span className="h-0.5 bg-line-strong" />
                        <span className="h-0.5 bg-line-strong" />
                        <span className="h-0.5 w-2/3 bg-line-strong" />
                      </span>
                    ) : (
                      <span
                        aria-hidden="true"
                        className="block h-2 w-full bg-primary-soft"
                      />
                    )}
                    <span className="sr-only">{t("started")}</span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="lg" onClick={onClose}>
            {t("board")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
