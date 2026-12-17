"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useDialogReturnFocus } from "../logic/use-dialog-return-focus";

export type OutcomeToolsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 成果の画面と同じ、次の一歩と調査の道具。 */
  children: ReactNode;
};

/**
 * 続きの盤面から、成果の画面の「次の一歩と検証の道具」を同じ部品のまま開く。
 * 成果の画面では閉じても中身が残るので、ここでも一度開いた中身は閉じても外さない
 * （書きかけの入力や、AI が作っている途中の結果を失わない）。中身は別の箱に描き、開いている間だけ欄の中へ差し込む。
 */
export function OutcomeToolsDialog({
  open,
  onOpenChange,
  children,
}: OutcomeToolsDialogProps) {
  const t = useTranslations("app.roomOutcome");
  const returnFocus = useDialogReturnFocus();
  const [host] = useState(() =>
    typeof document === "undefined" ? null : document.createElement("div"),
  );
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          aria-describedby={undefined}
          className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto"
          {...returnFocus}
        >
          <DialogHeader>
            <DialogTitle className="text-lg font-bold">
              {t("tools")}
            </DialogTitle>
          </DialogHeader>
          <div
            ref={(node) => {
              if (node && host && host.parentNode !== node)
                node.appendChild(host);
            }}
          />
        </DialogContent>
      </Dialog>
      {host && opened ? createPortal(children, host) : null}
    </>
  );
}
