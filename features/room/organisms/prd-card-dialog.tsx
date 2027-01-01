"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { boardEventBoundary } from "../logic/board-event-boundary";
import type { PrdView } from "../logic/use-board-prd-card";
import { PrdViewSwitch } from "../molecules/prd-view-switch";
import { outcomePrdSections } from "./outcome-prd-sections-lazy";

export type PrdCardDialogProps = {
  open: boolean;
  /** 閉じる・ほかの開き方へ移る。閉じると盤面の札に戻る。 */
  onViewChange: (view: PrdView) => void;
  /** スマホ縦は横に並べられない。 */
  sideAvailable?: boolean;
  /** 成果の PRD の文書（OutcomePrdView）。 */
  children: ReactNode;
};

/**
 * 続きのキャンバスの PRD を全画面で開き、PRD だけに集中して書く（ADR 0052）。
 * 画面の帯などは付けず、右上にほかの開き方へ移る印と閉じるだけを置く。
 */
export function PrdCardDialog({
  open,
  onViewChange,
  sideAvailable = true,
  children,
}: PrdCardDialogProps) {
  const t = useTranslations("app.prdCard");
  // 開く前にフォーカスのあった所（盤面の札の「全画面で開く」など）。DialogTrigger を使わないので自分で覚える。
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onViewChange("board");
      }}
    >
      <DialogContent
        {...boardEventBoundary}
        className="top-0 left-0 block h-dvh w-screen max-w-none translate-x-0 translate-y-0 overflow-y-auto rounded-none border-0 p-0 shadow-none [--surface-from:1]"
        data-testid="prd-card-dialog"
        onOpenAutoFocus={(event) => {
          const active = document.activeElement;
          opener.current =
            active instanceof HTMLElement && active !== document.body
              ? active
              : null;
          // 別の開き方で打っていた節があれば、最初のボタンでなくその節へ戻す。
          const scope = event.currentTarget;
          const editor =
            scope instanceof HTMLElement
              ? scope.querySelector("[data-prd-autofocus] .cm-content")
              : null;
          if (!(editor instanceof HTMLElement)) return;
          event.preventDefault();
          // 入力欄の focus で、打っていた位置（入力欄が持つ選択）へカーソルを戻す。
          outcomePrdSections.loaded()?.focusPrdEditor(editor);
        }}
        onCloseAutoFocus={(event) => {
          // 横・盤面の札で打っていた節を開き直したなら、開いたボタンへ戻さずその節へ移す。
          const editor = document.querySelector(
            "[data-prd-autofocus] .cm-content",
          );
          const back = opener.current;
          opener.current = null;
          if (!(editor instanceof HTMLElement)) {
            // 開いたボタンへ戻す。横の欄から開いたなどで消えていれば、これまでどおりにする。
            if (back?.isConnected) {
              event.preventDefault();
              back.focus({ preventScroll: true });
            }
            return;
          }
          event.preventDefault();
          // 入力欄の focus で、打っていた位置（入力欄が持つ選択）へカーソルを戻す。
          outcomePrdSections.loaded()?.focusPrdEditor(editor);
        }}
      >
        <DialogDescription className="sr-only">{t("lead")}</DialogDescription>
        {/* 閉じるボタン（右上）に重ねない。 */}
        <div className="sticky top-0 z-10 mr-12 ml-auto flex w-fit justify-end rounded-b-lg bg-background/90 px-1 pt-2">
          <PrdViewSwitch
            current="full"
            onChange={onViewChange}
            sideAvailable={sideAvailable}
          />
        </div>
        <div className="mx-auto w-full max-w-[1040px] px-10 pt-10 pb-18 max-[639px]:px-5 max-[639px]:pt-4">
          {/* 節の名前が左の列に並ぶ幅（outcome-prd-view.module.css）では、題も本文の列にそろえる。 */}
          <DialogTitle className="mb-6 text-[40px]/12 font-bold min-[720px]:pl-42 max-[639px]:mb-4 max-[639px]:text-[30px]/10">
            {t("title")}
          </DialogTitle>
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
