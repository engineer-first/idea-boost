"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { type CSSProperties, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { MemberAvatarId } from "@/contracts/member-avatar";
import type { NoteColor } from "@/contracts/room-protocol";
import {
  SHARING_REACTION_DURATION_MS,
  type SharingReactionKind,
} from "@/contracts/sharing-reactions";
import { MemberAvatar, NOTE_COLOR_STYLES } from "@/features/room-members";
import {
  canPlayMotion,
  createBurst,
  createRing,
  emitParticles,
} from "../logic/particle-burst";
import { SHARING_REACTION_OPTIONS } from "../logic/sharing-reaction-options";
import {
  sharingReactionMilestone,
  sharingReactionScale,
} from "../logic/sharing-reaction-stacks";
import styles from "./sharing-reaction-display.module.css";

const MAX_AVATARS = 3;

export type SharingReactionSender = {
  userId: string;
  name: string;
  color: NoteColor;
  avatarId?: MemberAvatarId;
};

export type SharingReactionDisplayProps = {
  reactions: ReadonlyArray<{
    id: string;
    slot: number;
    kind: SharingReactionKind;
    count: number;
    senders: readonly SharingReactionSender[];
  }>;
};

export function SharingReactionDisplay({
  reactions,
}: SharingReactionDisplayProps) {
  const t = useTranslations("app.boardReaction");
  if (reactions.length === 0 || typeof document === "undefined") return null;

  return createPortal(
    <TooltipProvider>
      <div
        className={styles.display}
        role="status"
        aria-label={t("received")}
        aria-live="polite"
        aria-atomic="false"
        aria-relevant="additions"
      >
        {reactions.map((reaction) => (
          <ReactionStack key={reaction.id} {...reaction} />
        ))}
      </div>
    </TooltipProvider>,
    document.body,
  );
}

function ReactionStack({
  slot,
  kind,
  count,
  senders,
}: SharingReactionDisplayProps["reactions"][number]) {
  const t = useTranslations("app.boardReaction") as (key: string) => string;
  const bodyRef = useRef<HTMLDivElement>(null);
  const previous = useRef({ count: 0, senders: 0 });
  const fadeRef = useRef<Animation | undefined>(undefined);
  const scale = sharingReactionScale(count);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    const image = body?.querySelector<HTMLImageElement>("[data-sprite]");
    const before = previous.current;
    previous.current = { count, senders: senders.length };
    if (!body || !image || count === before.count) return;
    // 最後に押されてからの時間で消えるよう、押されるたびに消える動きをかけ直す。
    fadeRef.current?.cancel();
    fadeRef.current = body.animate?.(
      [{ opacity: 1 }, { opacity: 1, offset: 0.84 }, { opacity: 0 }],
      { duration: SHARING_REACTION_DURATION_MS, fill: "forwards" },
    );
    if (canPlayMotion() && before.count > 0) {
      const from = sharingReactionScale(before.count);
      image.animate?.(
        [
          { scale: String(from * 0.88) },
          { scale: String(scale * 1.2), offset: 0.35 },
          { scale: String(scale * 0.96), offset: 0.65 },
          { scale: String(scale) },
        ],
        { duration: 320, easing: "ease-out" },
      );
      const box = image.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      const sprite = { kind: "image", image } as const;
      const colors = senders.flatMap(({ color }) => [
        NOTE_COLOR_STYLES[color].accentColor,
        NOTE_COLOR_STYLES[color].backgroundColor,
      ]);
      const joined = senders.at(-1);
      const milestone = sharingReactionMilestone(before.count, count);
      emitParticles([
        ...createBurst({
          x,
          y,
          count: Math.min(3, count - before.count + 1),
          speed: 260,
          size: 24,
          life: 0.8,
          shapes: [sprite],
        }),
        // 別の人が重なった瞬間は、その人の色の輪で分かるようにする。
        ...(joined && senders.length > before.senders
          ? [
              createRing(
                x,
                y,
                70 * scale,
                NOTE_COLOR_STYLES[joined.color].accentColor,
              ),
            ]
          : []),
        ...(milestone
          ? createBurst({
              x,
              y,
              count: milestone === "big" ? 10 : 7,
              speed: milestone === "big" ? 440 : 360,
              size: 32,
              life: 1,
              shapes: [sprite],
            })
          : []),
        ...(milestone === "big"
          ? createBurst({
              x,
              y,
              count: 22,
              speed: 480,
              size: 12,
              life: 1.2,
              shapes: colors.map((color) => ({ kind: "paper", color })),
            })
          : []),
      ]);
    }
  }, [count, scale, senders]);

  const [first] = senders;
  return (
    <div
      className={styles.reaction}
      data-kind={kind}
      data-slot-index={slot}
      style={{ "--slot": slot } as CSSProperties}
    >
      <div ref={bodyRef} className={styles.body}>
        <span role="img" aria-label={t(kind)} className={styles.picture}>
          <Image
            src={SHARING_REACTION_OPTIONS[kind].imageSrc}
            alt=""
            width={80}
            height={80}
            loading="eager"
            draggable={false}
            data-sprite=""
            className={styles.image}
            style={{ scale: String(scale) }}
          />
        </span>
        {first || count > 1 ? (
          <span
            className={styles.label}
            data-testid="reaction-label"
            style={
              first && senders.length === 1
                ? {
                    backgroundColor:
                      NOTE_COLOR_STYLES[first.color].backgroundColor,
                    color: NOTE_COLOR_STYLES[first.color].foregroundColor,
                  }
                : undefined
            }
          >
            {first && senders.length === 1 ? (
              <span className={styles.name}>{first.name}</span>
            ) : null}
            {senders.length > 1 ? (
              <span className={styles.avatars} aria-hidden="true">
                {senders.slice(0, MAX_AVATARS).map((sender) => (
                  <MemberAvatar
                    key={sender.userId}
                    name={sender.name}
                    color={sender.color}
                    avatarId={sender.avatarId}
                    size={24}
                  />
                ))}
                {senders.length > MAX_AVATARS ? (
                  <span className={styles.more}>
                    +{senders.length - MAX_AVATARS}
                  </span>
                ) : null}
              </span>
            ) : null}
            {count > 1 ? <span className={styles.count}>×{count}</span> : null}
          </span>
        ) : null}
      </div>
    </div>
  );
}
