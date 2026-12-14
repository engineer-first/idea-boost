"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { captureAnalyticsEvent } from "@/lib/analytics/capture-event";
import { NEXT_PATH_KEYS, type NextPathKey } from "../logic/outcome-rim";
import { NEXT_PATH_ICONS } from "./outcome-rim";

export type OutcomeBreakDialogProps = {
  open: boolean;
  /** 決まったアイデア。 */
  idea: string;
  /** ほかの人がもう始めた道。小さな見本を添える。 */
  started: { mockup: boolean; prd: boolean };
  /** つながっていない間。持って帰る（ブラウザの中で済む）以外は押せない。盤面の札と同じ。 */
  disabled?: boolean;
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
  disabled = false,
  onSelect,
  onClose,
}: OutcomeBreakDialogProps) {
  const t = useTranslations("app.outcomeBreak");
  const tPath = useTranslations("app.boardMinimap.nextPath");
  // PRD ができた後は、作るのでなく開く。盤面の地図の区画と同じ言い方にそろえる。
  const tStart = useTranslations("app.boardMinimap.start");
  // 出たことは 1 度だけ数える（道具の窓を開いている間に隠れて、また出ることがある）。
  const shownRef = useRef(false);
  useEffect(() => {
    if (!open || shownRef.current) return;
    shownRef.current = true;
    void captureAnalyticsEvent("outcome_break_shown", {});
  }, [open]);
  const close = () => {
    void captureAnalyticsEvent("outcome_break_chosen", { path: "close" });
    onClose();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[calc(100dvh-2rem)] max-w-2xl gap-6 overflow-y-auto px-6 py-10 sm:px-10"
        // 選んだ道で次の 1 枚（保存・共有）を開くので、閉じた後に盤面のどこかへ戻さない。
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader className="items-center">
          <DialogTitle className="text-center text-5xl leading-tight font-extrabold tracking-wide">
            {t("title")}
          </DialogTitle>
        </DialogHeader>
        <p className="flex flex-wrap items-center justify-center gap-2 text-center text-xl font-bold">
          {idea}
          <span className="sr-only">、</span>
          <span className="shrink-0 -rotate-6 rounded-full border-2 border-state-decided bg-background px-2 py-0.5 text-xs font-bold text-state-decided-text">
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
                // 持って帰るはブラウザの中で済むので、つながっていなくても押せる。
                disabled={disabled && key !== "take"}
                className="relative flex items-center gap-3 rounded-lg border border-line-strong bg-background px-5 py-4 text-base font-bold whitespace-nowrap text-foreground sm:px-2 hover:border-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-ring disabled:border-dashed disabled:text-muted-foreground sm:min-h-28 sm:flex-col sm:justify-center"
                onClick={() => {
                  void captureAnalyticsEvent("outcome_break_chosen", {
                    path: key,
                  });
                  onSelect(key);
                }}
              >
                <Icon
                  aria-hidden="true"
                  className="size-8 shrink-0 text-primary"
                />
                {key === "prd" && started.prd ? tStart("prd") : tPath(key)}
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
                    <span className="sr-only">、{t("started")}</span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full sm:w-auto"
            onClick={close}
          >
            {t("board")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
