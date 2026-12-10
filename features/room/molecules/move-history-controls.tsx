"use client";

import { Redo2, Undo2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import toolMotion from "@/components/ui/tool-motion.module.css";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { TOOL_ICON_SCALE } from "./tool-icon-scale";

export type MoveHistoryAction = {
  label: string;
  reason: string | null;
  disabled: boolean;
};

export type MoveHistoryControlsProps = {
  undo: MoveHistoryAction;
  redo: MoveHistoryAction;
  pending: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** 左の縦の道具の列に置くとき、元に戻す・やり直すを縦に並べる。 */
  vertical?: boolean;
  /** 次の元に戻すが移動でないとき（フリーボードで消した付箋を戻すとき）の名前と、英語の説明。 */
  undoName?: string;
  undoDescription?: string;
  /** 次のやり直しが移動でないとき（マインドマップの操作をやり直すとき）の名前と、英語の説明。 */
  redoName?: string;
  redoDescription?: string;
};

export function MoveHistoryControls({
  undo,
  redo,
  pending,
  onUndo,
  onRedo,
  vertical = false,
  undoName,
  undoDescription,
  redoName,
  redoDescription,
}: MoveHistoryControlsProps) {
  const locale = useLocale();
  const t = useTranslations("app.boardMoveHistory");
  const id = useId();
  return (
    <TooltipProvider>
      <fieldset
        className={`pointer-events-auto flex min-w-0 shrink-0 items-center gap-1 ${vertical ? "flex-col max-[639px]:flex-row" : ""}`}
        aria-label={t("label")}
        aria-busy={pending}
      >
        <p className="sr-only">{t("description")}</p>
        {(
          [
            {
              action: undo,
              name: undoName ?? t("undo"),
              shortcut: "Ctrl / Cmd + Z",
              onClick: onUndo,
              Icon: Undo2,
              direction: "undo",
            },
            {
              action: redo,
              name: redoName ?? t("redo"),
              shortcut: "Ctrl / Cmd + Shift + Z",
              onClick: onRedo,
              Icon: Redo2,
              direction: "redo",
            },
          ] as const
        ).map(({ action, name, shortcut, onClick, Icon, direction }) => {
          const disabled = pending || action.disabled;
          const reason =
            locale === "en" && action.reason
              ? t("unavailable")
              : (action.reason ?? "");
          const actionDescription =
            locale === "en"
              ? direction === "undo"
                ? (undoDescription ?? t("undoDescription"))
                : (redoDescription ?? t("redoDescription"))
              : action.label;
          const description =
            locale === "en"
              ? `${name} (${shortcut}). ${actionDescription}. ${pending ? t("pending") : reason}`
              : `${name}（${shortcut}）。${actionDescription}。${pending ? t("pending") : reason}`;
          const shortcutLabel =
            locale === "en"
              ? `${name} (${shortcut})`
              : `${name}（${shortcut}）`;
          const tooltipText = reason
            ? `${shortcutLabel} — ${reason}`
            : shortcutLabel;
          return (
            <Tooltip key={direction}>
              <TooltipTrigger asChild>
                <fieldset
                  tabIndex={disabled ? 0 : undefined}
                  aria-label={disabled ? name : undefined}
                  aria-describedby={disabled ? `${id}-${direction}` : undefined}
                  className="inline-flex min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className={toolMotion.button}
                    disabled={disabled}
                    onClick={onClick}
                    aria-label={name}
                    aria-describedby={`${id}-${direction}`}
                  >
                    <Icon
                      aria-hidden="true"
                      style={{ scale: TOOL_ICON_SCALE.history }}
                    />
                  </Button>
                </fieldset>
              </TooltipTrigger>
              <TooltipContent
                side={vertical ? "right" : "top"}
                className="max-w-64"
              >
                {tooltipText}
              </TooltipContent>
              <span id={`${id}-${direction}`} className="sr-only">
                {description}
              </span>
            </Tooltip>
          );
        })}
        {pending ? (
          <span role="status" className="sr-only">
            {t("pending")}
          </span>
        ) : null}
      </fieldset>
    </TooltipProvider>
  );
}
