"use client";

import { MousePointer2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Hint, TooltipProvider } from "@/components/ui/tooltip";
import styles from "./decision-mode-tray.module.css";

// 決定のステップのモード。人ごとに持ち、ほかの人と共有しない。
// normal: 普段の盤面 / decide: 押した付箋に決定のはんこを押す / exclude: 押した付箋を続けて除外する。
export type DecisionMode = "normal" | "decide" | "exclude";

export type DecisionModeTrayProps = {
  mode: DecisionMode;
  onModeChange: (mode: DecisionMode) => void;
  disabled?: boolean;
  // 候補が無いときは決定のはんこを持てない（除外を戻すために除外のはんこは持てる）。
  decideDisabled?: boolean;
};

// はんこを手に取る台（2026-12-15 にオーナーが選んだ案 E）。台のはんこを手に取ると、
// そのはんこがカーソルになる。持っているはんこの所は空いた穴になり、もう一度押すと台へ戻して通常に戻る。
export function DecisionModeTray({
  mode,
  onModeChange,
  disabled = false,
  decideDisabled = false,
}: DecisionModeTrayProps) {
  const t = useTranslations("app.boardPhaseLoop");
  const pick = (next: Exclude<DecisionMode, "normal">) =>
    onModeChange(mode === next ? "normal" : next);
  return (
    <TooltipProvider>
      <fieldset
        aria-label={t("modes")}
        className={`pointer-events-auto ${styles.tray}`}
        data-testid="decision-mode-tray"
      >
        <Hint label={t("modeNormal")}>
          <button
            type="button"
            aria-pressed={mode === "normal"}
            aria-label={t("modeNormal")}
            className={styles.normal}
            disabled={disabled}
            onClick={() => onModeChange("normal")}
          >
            <MousePointer2 aria-hidden="true" className="size-5" />
          </button>
        </Hint>
        <Hint label={t("modeDecide")}>
          <button
            type="button"
            aria-pressed={mode === "decide"}
            aria-label={t("modeDecide")}
            className={styles.slot}
            disabled={disabled || decideDisabled}
            onClick={() => pick("decide")}
          >
            <span aria-hidden="true" className={styles.hole} />
            <span
              aria-hidden="true"
              className={`${styles.seal} ${styles.decide}`}
            >
              {t("modeDecide")}
            </span>
          </button>
        </Hint>
        <Hint label={t("modeExclude")}>
          <button
            type="button"
            aria-pressed={mode === "exclude"}
            aria-label={t("modeExclude")}
            className={styles.slot}
            disabled={disabled}
            onClick={() => pick("exclude")}
          >
            <span aria-hidden="true" className={styles.hole} />
            <span
              aria-hidden="true"
              className={`${styles.seal} ${styles.exclude}`}
            >
              {t("modeExclude")}
            </span>
          </button>
        </Hint>
      </fieldset>
    </TooltipProvider>
  );
}
