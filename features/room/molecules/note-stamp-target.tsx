"use client";

import { Check } from "lucide-react";
import type { ComponentProps, PointerEvent as ReactPointerEvent } from "react";
import styles from "./note-stamp-target.module.css";

export type ExcludeStampTargetProps = {
  // 除外した付箋の上では「戻す」のはんこにする。
  restore: boolean;
  label: string;
  stamp: string;
  disabled: boolean;
  onPress: () => void;
};

// 「除外」のはんこを手に取っている間に、付箋の上へ重ねる当たり判定。
// マウスでは、はんこがカーソルに付いて動く。押したら除外（除外済みなら戻す）し、はんこは手に持ったまま。
export function ExcludeStampTarget({
  restore,
  label,
  stamp,
  disabled,
  onPress,
}: ExcludeStampTargetProps) {
  return (
    <button
      type="button"
      aria-label={label}
      data-exclude-target={restore ? "restore" : "exclude"}
      disabled={disabled}
      className={`${styles.target} ${styles.stamp} ${restore ? styles.restore : ""}`}
      onPointerMove={moveStamp}
      onPointerLeave={(event) => clearStamp(event.currentTarget)}
      onClick={onPress}
    >
      <span aria-hidden="true" className={styles.cursor}>
        <span className={styles.mark}>{stamp}</span>
      </span>
    </button>
  );
}

export type RunoffPickTargetProps = {
  picked: boolean;
  label: string;
  disabled: boolean;
  onToggle: () => void;
};

// 決選投票に使う付箋を選ぶ間に、付箋の上へ重ねる選択。押すたびに選ぶ・外すが切り替わる。
export function RunoffPickTarget({
  picked,
  label,
  disabled,
  onToggle,
}: RunoffPickTargetProps) {
  return (
    <button
      type="button"
      aria-pressed={picked}
      aria-label={label}
      data-runoff-pick={picked ? "picked" : "unpicked"}
      disabled={disabled}
      className={`${styles.target} ${styles.pick}`}
      onClick={onToggle}
    >
      <span aria-hidden="true" className={styles.check}>
        {picked ? <Check className="size-4" strokeWidth={3} /> : null}
      </span>
    </button>
  );
}

export type AdoptTargetProps = Omit<
  ComponentProps<"button">,
  "type" | "aria-label" | "className" | "children"
> & {
  label: string;
  // はんこがカーソルの代わりに付いて動く間は、矢印のカーソルを消す。
  hidesCursor: boolean;
};

// 決定するモードの間に、付箋の上へ重ねる当たり判定。はんこと枠は付箋のほうが描く。
export function AdoptTarget({
  label,
  hidesCursor,
  ...handlers
}: AdoptTargetProps) {
  return (
    <button
      type="button"
      data-adopt-target="true"
      aria-label={label}
      className={`absolute inset-0 z-20 rounded-[inherit] border-4 border-transparent bg-transparent outline-none ${
        hidesCursor ? "cursor-none" : "cursor-pointer"
      }`}
      {...handlers}
    />
  );
}

// はんこの位置を、付箋の左上からの px で書く。盤面の倍率で割り、拡大しても指した所に出す。
function moveStamp(event: ReactPointerEvent<HTMLButtonElement>): void {
  if (event.pointerType === "touch") return;
  const target = event.currentTarget;
  const rect = target.getBoundingClientRect();
  const scale = target.offsetWidth > 0 ? rect.width / target.offsetWidth : 1;
  if (!Number.isFinite(scale) || scale <= 0) return;
  target.style.setProperty(
    "--stamp-x",
    `${(event.clientX - rect.left) / scale}px`,
  );
  target.style.setProperty(
    "--stamp-y",
    `${(event.clientY - rect.top) / scale}px`,
  );
}

function clearStamp(target: HTMLElement): void {
  target.style.removeProperty("--stamp-x");
  target.style.removeProperty("--stamp-y");
}
