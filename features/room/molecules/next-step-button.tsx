"use client";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FocusEvent, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import styles from "./next-step-button.module.css";

// 「次のステップへ」。工程固有の条件を満たしていれば、参加者の誰でもいつでも押せる
// （ADR 0037）。押すと全員に予告が出るので、ここでは確認を挟まない。

// 押せない間に、何を待てば進めるかをボタンの文言と面で示す。
export type NextStepWaiting =
  | { kind: "decision" }
  // 自分の票が残っている。
  | { kind: "votes" }
  // 自分は使い切ったが、ほかの人の票が残っている。
  | { kind: "votesOthers" }
  | { kind: "connection" };

export type NextStepButtonProps = {
  disabled: boolean;
  waiting?: NextStepWaiting;
  onPress: () => void;
  // 目を向けてほしいとき（条件がそろった・自分が「まって！」で止めた後）に光らせる。
  emphasized?: boolean;
  /**
   * label：文言つきのボタン（狭い画面の右上の操作欄）。
   * arrow：中央のステップの帯の右端に置く丸い矢印。名前は文言と同じで読み上げられ、
   * 待ちの理由は帯の下に別に出す（#1680）。
   */
  appearance?: "label" | "arrow";
};

export function nextStepWaitingLabel(
  waiting: NextStepWaiting | undefined,
  t: (key: string) => string,
) {
  if (waiting?.kind === "connection") return t("reconnecting");
  if (waiting?.kind === "decision") return t("decision");
  if (waiting?.kind === "votes") return t("votes");
  if (waiting?.kind === "votesOthers") return t("votesOthers");
  return null;
}

export function NextStepButton({
  disabled,
  waiting,
  onPress,
  emphasized = false,
  appearance = "label",
}: NextStepButtonProps) {
  const messages = useTranslations("app.boardNextPhase");
  const translate = messages as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const pendingLabel = disabled
    ? nextStepWaitingLabel(waiting, translate)
    : null;
  // 予告の間など押せない間にフォーカスを失ったら、また押せるようになったとき、
  // ほかへ移っていない限りここへ戻す（自分の予告を「やめる」で止めた後、
  // ほかの人の予告が「まって！」で止まった後のどちらも）。
  const buttonRef = useRef<HTMLButtonElement>(null);
  const lostFocusWhileDisabledRef = useRef(false);
  useEffect(() => {
    if (disabled || !lostFocusWhileDisabledRef.current) return;
    lostFocusWhileDisabledRef.current = false;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    buttonRef.current?.focus({ preventScroll: true });
  }, [disabled]);
  const stateClass = `${disabled ? styles.pending : emphasized ? styles.ready : ""} ${disabled && waiting?.kind === "connection" ? styles.reconnecting : ""}`;
  const shared = {
    ref: buttonRef,
    disabled,
    "data-emphasized": (!disabled && emphasized) || undefined,
    onClick: onPress,
    onBlur: (event: FocusEvent<HTMLButtonElement>) => {
      lostFocusWhileDisabledRef.current = event.currentTarget.disabled;
    },
  };
  if (appearance === "arrow") {
    const name = pendingLabel ?? messages("next");
    return (
      <span className={styles.group}>
        <Button
          type="button"
          size="icon"
          className={`size-10 rounded-full ${styles.arrow} ${stateClass}`}
          aria-label={name}
          title={name}
          {...shared}
        >
          <ArrowRight aria-hidden="true" className="size-5" />
        </Button>
      </span>
    );
  }
  return (
    <span className={styles.group}>
      <Button
        type="button"
        className={`text-sm h-10 px-4 max-[900px]:px-2 max-[900px]:text-sm ${stateClass}`}
        {...shared}
      >
        {/* 待ちの文言は「{messages("next")}」の幅に収め、隣の操作の位置を動かさない。 */}
        <span className={styles.label}>
          <span>{pendingLabel ?? messages("next")}</span>
          <span aria-hidden="true" className={styles.reserve}>
            {messages("next")}
          </span>
        </span>
      </Button>
    </span>
  );
}
