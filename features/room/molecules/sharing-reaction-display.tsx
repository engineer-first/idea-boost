"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { type CSSProperties, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import {
  canPlayMotion,
  createBurst,
  emitParticles,
} from "../logic/particle-burst";
import {
  type SharingReactionItem,
  sharingReactionScale,
} from "../logic/sharing-reaction-crowd";
import { SHARING_REACTION_OPTIONS } from "../logic/sharing-reaction-options";
import styles from "./sharing-reaction-display.module.css";

/** 何回分から、弾けるときに紙吹雪も飛ばすか。 */
const PAPER_WEIGHT = 4;
// 送った人の色ではなく、いつも全色を混ぜる。色から誰の反応かが分からないようにする。
const PAPER_COLORS = Object.values(NOTE_COLOR_STYLES).map(
  ({ accentColor }) => accentColor,
);

export type SharingReactionDisplayProps = {
  reactions: ReadonlyArray<
    Pick<
      SharingReactionItem,
      "id" | "kind" | "weight" | "x" | "y" | "delay" | "announced"
    >
  >;
  /**
   * 浮かべる枠（position を持つ要素）。渡すと画面の左 1/3 ではなくその中に収める（LP の実演）。
   * 枠がまだ無い間は null を渡す。
   */
  container?: HTMLElement | null;
};

export function SharingReactionDisplay({
  reactions,
  container,
}: SharingReactionDisplayProps) {
  const t = useTranslations("app.boardReaction");
  if (
    reactions.length === 0 ||
    container === null ||
    typeof document === "undefined"
  )
    return null;

  return createPortal(
    <div
      className={styles.display}
      data-contained={container !== undefined || undefined}
      role="status"
      aria-label={t("received")}
      aria-live="polite"
      aria-atomic="false"
      aria-relevant="additions"
    >
      {reactions.map((reaction) => (
        <Reaction key={reaction.id} {...reaction} container={container} />
      ))}
    </div>,
    container ?? document.body,
  );
}

function Reaction({
  kind,
  weight,
  x,
  y,
  delay,
  announced,
  container,
}: SharingReactionDisplayProps["reactions"][number] &
  Pick<SharingReactionDisplayProps, "container">) {
  const t = useTranslations("app.boardReaction") as (key: string) => string;
  const imageRef = useRef<HTMLImageElement>(null);
  const previousWeight = useRef(weight);
  const scale = sharingReactionScale(weight);

  useLayoutEffect(() => {
    const before = previousWeight.current;
    previousWeight.current = weight;
    if (weight === before || !canPlayMotion()) return;
    imageRef.current?.animate?.(
      [
        { scale: String(sharingReactionScale(before)) },
        { scale: String(scale * 1.15), offset: 0.4 },
        { scale: String(scale) },
      ],
      { duration: 260, easing: "ease-out" },
    );
  }, [weight, scale]);

  // 上がりきった所で、小さな絵に分かれて弾ける。
  function burst(): void {
    const image = imageRef.current;
    if (!image) return;
    const box = image.getBoundingClientRect();
    const center = {
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
      // 弾けた粒も、絵と同じ範囲（左 1/3 か、渡された枠）の中に収める。
      maxX: container?.getBoundingClientRect().right ?? window.innerWidth / 3,
    };
    emitParticles([
      ...createBurst({
        ...center,
        count: 5,
        speed: 300 * scale,
        size: 24 * scale,
        life: 0.8,
        shapes: [{ kind: "image", image }],
      }),
      ...(weight >= PAPER_WEIGHT
        ? createBurst({
            ...center,
            count: 12,
            speed: 420,
            size: 11,
            life: 1,
            shapes: PAPER_COLORS.map((color) => ({ kind: "paper", color })),
          })
        : []),
    ]);
  }

  return (
    <div
      className={styles.reaction}
      data-kind={kind}
      data-reaction=""
      style={{ "--x": x, "--y": y, "--delay": `${delay}ms` } as CSSProperties}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget) burst();
      }}
    >
      <span
        className={styles.picture}
        {...(announced
          ? { role: "img", "aria-label": t(kind) }
          : { "aria-hidden": true })}
      >
        <Image
          ref={imageRef}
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
    </div>
  );
}
