"use client";

import { ImagePlus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { BoardImageNotice } from "../logic/use-board-images";

// 選べるファイル。画像と Stitch の書き出し（zip）。
const ACCEPT =
  ".png,.jpg,.jpeg,.webp,.zip,image/png,image/jpeg,image/webp,application/zip";

export type BoardImageToolProps = {
  buttonClassName: string;
  /** 道具の列が縦なら right、横なら top に説明と知らせを出す。 */
  side: "top" | "right";
  /** 送っている途中の画面の数。 */
  pending: number;
  notice: BoardImageNotice | null;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
  onDismissNotice: () => void;
};

/** フリーボードの道具の列の「画像」。ファイルを選んで置く。置けなかった理由はボタンの横に出す。 */
export function BoardImageTool({
  buttonClassName,
  side,
  pending,
  notice,
  disabled = false,
  onFiles,
  onDismissNotice,
}: BoardImageToolProps) {
  const t = useTranslations("app.boardImages");
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="relative">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("tool")}
            className={buttonClassName}
            disabled={disabled}
            onClick={() => input.current?.click()}
          >
            {pending > 0 ? (
              <Spinner aria-hidden="true" />
            ) : (
              <ImagePlus aria-hidden="true" />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side={side} className="max-w-xs">
          {t("toolHint")}
        </TooltipContent>
      </Tooltip>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
      <span role="status" className="sr-only">
        {pending > 0 ? t("uploading") : ""}
      </span>
      {notice ? (
        <div
          role="alert"
          className={`absolute z-40 flex w-72 items-start gap-2 rounded-lg border p-3 text-sm leading-6 shadow-tool ${
            // 置けなかった失敗は危険の色、上限・形式の案内は注意の色。
            notice === "failed"
              ? "border-destructive bg-danger-soft text-danger-text"
              : "border-warning bg-warning-soft text-foreground"
          } ${
            side === "right"
              ? "top-0 left-full ml-2"
              : "bottom-full left-0 mb-2"
          }`}
        >
          <p className="min-w-0 flex-1">{t(`notice.${notice}`)}</p>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-7 shrink-0"
            aria-label={t("dismiss")}
            onClick={onDismissNotice}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}
