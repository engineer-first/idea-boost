"use client";

import { Smile } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import toolMotion from "@/components/ui/tool-motion.module.css";
import { Hint, TooltipProvider } from "@/components/ui/tooltip";
import type { SharingReactionKind } from "@/contracts/sharing-reactions";
import { SharingReactionChoices } from "./sharing-reaction-choices";
import styles from "./sharing-reaction-controls.module.css";

export type SharingReactionControlsProps = {
  disabled: boolean;
  onSendReaction: (kind: SharingReactionKind) => void;
};

type ReactionToolbarAnchor = {
  getBoundingClientRect: () => DOMRect;
  contextElement: HTMLElement;
};

export function SharingReactionControls({
  disabled,
  onSendReaction,
}: SharingReactionControlsProps) {
  const t = useTranslations("app.boardReaction");
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<ReactionToolbarAnchor | null>(null);
  // 道具の列が縦なら選ぶ帯を列の右に下端をそろえて、横（スマホ縦）なら列の上に左端をそろえて出す（#1681）。
  const [side, setSide] = useState<"right" | "top">("right");
  const updateSide = useCallback(() => {
    const box = anchorRef.current?.getBoundingClientRect();
    if (box) setSide(box.width > box.height ? "top" : "right");
  }, []);
  useEffect(() => {
    if (!open) return;
    updateSide();
    window.addEventListener("resize", updateSide);
    return () => window.removeEventListener("resize", updateSide);
  }, [open, updateSide]);
  const attachTrigger = useCallback((trigger: HTMLButtonElement | null) => {
    const anchor =
      trigger?.closest<HTMLElement>("[data-sharing-reaction-anchor]") ??
      trigger;
    // 再接続時もRadixへ基準を渡し直し、破棄されたrefの寸法を残さない。
    anchorRef.current = anchor
      ? {
          getBoundingClientRect: () => anchor.getBoundingClientRect(),
          contextElement: anchor,
        }
      : null;
  }, []);

  return (
    <TooltipProvider>
      <Popover
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen || !disabled) setOpen(nextOpen);
        }}
      >
        <PopoverAnchor virtualRef={anchorRef} />
        <Hint label={t("label")} side="right">
          <PopoverTrigger asChild>
            <Button
              ref={attachTrigger}
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("label")}
              aria-disabled={disabled}
              data-cursor-private="true"
              className={`${toolMotion.button} aria-disabled:opacity-50 aria-disabled:hover:bg-transparent`}
            >
              <Smile aria-hidden="true" />
            </Button>
          </PopoverTrigger>
        </Hint>
        <PopoverContent
          side={side}
          align={side === "top" ? "start" : "end"}
          aria-label={t("choose")}
          // 名前付きのカーソルがボタンの上に見えると、誰の反応かが分かってしまう。
          data-cursor-private="true"
          className={`${styles.bar} flex w-max items-center justify-center border-border bg-background shadow-tool`}
        >
          <SharingReactionChoices
            disabled={disabled}
            onSendReaction={onSendReaction}
          />
        </PopoverContent>
      </Popover>
    </TooltipProvider>
  );
}
