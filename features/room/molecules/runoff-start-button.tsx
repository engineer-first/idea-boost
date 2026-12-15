"use client";

import { Vote } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useBoardVotingSkipped } from "./skipped-steps-context";

export type RunoffStartButtonProps = {
  phaseNumber: number;
  // band: 広い画面の上中央の帯（丸い矢印の左）。label: 狭い画面の右上の操作欄。
  appearance: "band" | "label";
  disabled: boolean;
  onStart: () => void;
};

// 決選投票の入口。押すと、決選投票に使う付箋を選ぶ画面になる（始めるまでは誰にも届かない）。
// 開始待ちで投票を外したフェーズには戻る投票がないので出さない。
export function RunoffStartButton({
  phaseNumber,
  appearance,
  disabled,
  onStart,
}: RunoffStartButtonProps) {
  const t = useTranslations("app.boardPhaseLoop");
  if (useBoardVotingSkipped(phaseNumber)) return null;
  return (
    <Button
      type="button"
      variant="secondary"
      className={
        appearance === "band"
          ? "h-10 shrink-0 gap-1.5 rounded-full px-3 text-sm font-bold"
          : "h-10 shrink-0 gap-1.5 px-3 text-sm font-bold max-[900px]:px-2"
      }
      disabled={disabled}
      onClick={onStart}
      data-testid="runoff-start"
    >
      <Vote aria-hidden="true" className="size-4" />
      {t("runoff")}
    </Button>
  );
}
