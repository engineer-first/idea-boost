"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";

export type PrdCardToolProps = {
  buttonClassName: string;
  /** 道具の列が縦なら right、横なら top に名前を出す。 */
  side: "top" | "right";
  disabled?: boolean;
  /** 札が無ければ置き、あれば札へ移動して見せる（ADR 0052）。 */
  onPress: () => void;
};

/** 続きのキャンバスの道具の列の「企画書」。印は短い名前の文字の札にする（絵だけでは何か分かりにくい）。 */
export function PrdCardTool({
  buttonClassName,
  side,
  disabled = false,
  onPress,
}: PrdCardToolProps) {
  const t = useTranslations("app.prdCard");
  return (
    <Hint label={t("toolHint")} side={side}>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        data-prd-card-tool=""
        aria-label={t("tool")}
        className={buttonClassName}
        disabled={disabled}
        onClick={onPress}
      >
        <span
          aria-hidden="true"
          className="rounded-[4px] border-[1.5px] border-current px-0.5 text-[10px] leading-[14px] font-bold"
        >
          {t("toolMark")}
        </span>
      </Button>
    </Hint>
  );
}
