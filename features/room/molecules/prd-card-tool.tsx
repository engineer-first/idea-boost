"use client";

import { ScrollText } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export type PrdCardToolProps = {
  buttonClassName: string;
  /** 道具の列が縦なら right、横なら top に名前を出す。 */
  side: "top" | "right";
  disabled?: boolean;
  /** 札が無ければ置き、あれば札へ移動して見せる（ADR 0052）。 */
  onPress: () => void;
};

/** 続きのキャンバスの道具の列の「PRD」。 */
export function PrdCardTool({
  buttonClassName,
  side,
  disabled = false,
  onPress,
}: PrdCardToolProps) {
  const t = useTranslations("app.prdCard");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={t("tool")}
          className={buttonClassName}
          disabled={disabled}
          onClick={onPress}
        >
          <ScrollText aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side}>{t("toolHint")}</TooltipContent>
    </Tooltip>
  );
}
