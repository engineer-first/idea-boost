"use client";

import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export type StitchPromptToolProps = {
  buttonClassName: string;
  /** 道具の列が縦なら right、横なら top に名前を出す。 */
  side: "top" | "right";
  open: boolean;
  disabled?: boolean;
  onToggle: () => void;
};

/** 続きのキャンバスの道具の列の「依頼文の雛形」。押すと右の欄を開き、もう一度押すと閉じる。 */
export function StitchPromptTool({
  buttonClassName,
  side,
  open,
  disabled = false,
  onToggle,
}: StitchPromptToolProps) {
  const t = useTranslations("app.stitchPrompt");
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={open ? "secondary" : "ghost"}
          size="icon-sm"
          aria-label={t("tool")}
          aria-pressed={open}
          className={buttonClassName}
          disabled={disabled}
          onClick={onToggle}
        >
          <FileText aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side={side}>{t("tool")}</TooltipContent>
    </Tooltip>
  );
}
