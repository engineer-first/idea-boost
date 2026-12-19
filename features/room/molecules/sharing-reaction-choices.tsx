"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  SHARING_REACTION_KINDS,
  type SharingReactionKind,
} from "@/contracts/sharing-reactions";
import { cn } from "@/lib/utils";
import { SHARING_REACTION_OPTIONS } from "../logic/sharing-reaction-options";
import { useSharingReactionMotion } from "../logic/use-sharing-reaction-motion";
import styles from "./sharing-reaction-controls.module.css";

export type SharingReactionChoicesProps = {
  disabled: boolean;
  onSendReaction: (kind: SharingReactionKind) => void;
  /** 盤面の上の案内に置くときは、指でも押しやすい大きさにする。 */
  large?: boolean;
};

/** 5 種類のリアクションのボタン。道具の列の帯と、発表者の案内の中の両方で使う。 */
export function SharingReactionChoices({
  disabled,
  onSendReaction,
  large = false,
}: SharingReactionChoicesProps) {
  const t = useTranslations("app.boardReaction");
  const translate = t as (key: string) => string;
  const motion = useSharingReactionMotion(disabled);
  return (
    <>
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
            className={cn(
              styles.choice,
              "aria-disabled:hover:bg-transparent",
              large && styles.large,
            )}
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
    </>
  );
}
