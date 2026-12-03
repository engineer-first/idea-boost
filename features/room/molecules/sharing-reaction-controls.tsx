"use client";

import { Smile } from "lucide-react";
import Image from "next/image";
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  SHARING_REACTION_KINDS,
  type SharingReactionKind,
} from "@/contracts/sharing-reactions";
import { SHARING_REACTION_OPTIONS } from "../logic/sharing-reaction-options";
import { useSharingReactionMotion } from "../logic/use-sharing-reaction-motion";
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
  const translate = t as (key: string) => string;
  const [open, setOpen] = useState(false);
  const motion = useSharingReactionMotion(disabled);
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
          motion.stop();
          if (!nextOpen || !disabled) setOpen(nextOpen);
        }}
      >
        <PopoverAnchor virtualRef={anchorRef} />
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                ref={attachTrigger}
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t("label")}
                aria-disabled={disabled}
                className={`${toolMotion.button} aria-disabled:opacity-50 aria-disabled:hover:bg-transparent`}
              >
                <Smile aria-hidden="true" />
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="right">{t("label")}</TooltipContent>
        </Tooltip>
        <PopoverContent
          side={side}
          align={side === "top" ? "start" : "end"}
          aria-label={t("choose")}
          className={`${styles.bar} flex w-max items-center justify-center border-border bg-background shadow-tool`}
        >
          {SHARING_REACTION_KINDS.map((kind) => {
            const option = SHARING_REACTION_OPTIONS[kind];
            return (
              <Button
                key={kind}
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={translate(`send.${kind}`)}
                aria-disabled={disabled}
                className={`${styles.choice} aria-disabled:hover:bg-transparent`}
                onPointerEnter={(event) => {
                  if (event.pointerType !== "touch")
                    motion.preview(event.currentTarget, true);
                }}
                onPointerLeave={(event) => motion.stop(event.currentTarget)}
                onPointerCancel={(event) => motion.stop(event.currentTarget)}
                onFocus={(event) => {
                  if (event.currentTarget.matches(":focus-visible"))
                    motion.preview(event.currentTarget);
                }}
                onBlur={(event) => motion.stop(event.currentTarget)}
                onKeyDown={(event) => {
                  if (
                    (event.key === "Enter" || event.key === " ") &&
                    (event.repeat || event.nativeEvent.isComposing)
                  )
                    event.preventDefault();
                }}
                onClick={(event) => {
                  if (disabled) return;
                  motion.press(event.currentTarget);
                  onSendReaction(kind);
                }}
              >
                <Image
                  src={option.imageSrc}
                  alt=""
                  width={28}
                  height={28}
                  loading="eager"
                  draggable={false}
                  className={`${styles.image} h-auto w-7 max-w-none shrink-0`}
                />
              </Button>
            );
          })}
        </PopoverContent>
      </Popover>
    </TooltipProvider>
  );
}
