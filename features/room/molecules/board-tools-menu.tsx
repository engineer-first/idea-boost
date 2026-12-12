"use client";

import {
  ClipboardCopy,
  FileDown,
  ImageDown,
  LoaderCircle,
  MoreHorizontal,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { BoardExportFormat } from "../logic/board-export-plan";
import styles from "./board-tools-menu.module.css";

type MenuStatus = "idle" | "copied" | "failed" | "saved" | "saveFailed";

const STATUS_MESSAGE = {
  copied: "copied",
  failed: "copyFailed",
  saved: "saved",
  saveFailed: "saveFailed",
} as const;

export type BoardToolsMenuProps = {
  // 板の付箋を文字にしてコピーする。自分の AI や議事録へ貼るため。失敗したら reject する。
  onCopyText?: () => Promise<void>;
  // 盤面全体を見たままの PDF・画像にして保存する。失敗したら reject する。
  onExport?: (format: BoardExportFormat) => Promise<void>;
  // 道具の列のほかのボタンと同じ大きさにするクラス。
  buttonClassName?: string;
};

// 道具の列の最後の「…」。ふだん使わない操作（文字でコピー・PDF や画像で保存）をしまう。
// 道具を足したときも、常に出すほどではないものはここに入れる。
export function BoardToolsMenu({
  onCopyText,
  onExport,
  buttonClassName,
}: BoardToolsMenuProps) {
  const t = useTranslations("app.freeBoard.features");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<MenuStatus>("idle");
  const [exporting, setExporting] = useState<BoardExportFormat | null>(null);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setStatus("idle");
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={open ? "secondary" : "ghost"}
          size="icon-sm"
          aria-label={t("menu")}
          className={buttonClassName}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="right" align="end" className={styles.menu}>
        {onCopyText || onExport ? (
          <>
            {onCopyText ? (
              <button
                type="button"
                className={styles.item}
                onClick={() => {
                  onCopyText().then(
                    () => setStatus("copied"),
                    () => setStatus("failed"),
                  );
                }}
              >
                <span aria-hidden="true" className={styles.icon}>
                  <ClipboardCopy />
                </span>
                {t("copyText")}
              </button>
            ) : null}
            {onExport
              ? (["pdf", "png"] as const).map((format) => (
                  <button
                    key={format}
                    type="button"
                    className={styles.item}
                    // 押したボタンからフォーカスを落とさないよう、disabled にせず押しても何もしない。
                    aria-disabled={exporting !== null || undefined}
                    aria-busy={exporting === format || undefined}
                    onClick={() => {
                      if (exporting !== null) return;
                      setExporting(format);
                      setStatus("idle");
                      onExport(format)
                        .then(
                          () => setStatus("saved"),
                          () => setStatus("saveFailed"),
                        )
                        .finally(() => setExporting(null));
                    }}
                  >
                    <span aria-hidden="true" className={styles.icon}>
                      {exporting === format ? (
                        <LoaderCircle className="animate-spin motion-reduce:animate-none" />
                      ) : format === "pdf" ? (
                        <FileDown />
                      ) : (
                        <ImageDown />
                      )}
                    </span>
                    {t(format === "pdf" ? "savePdf" : "savePng")}
                  </button>
                ))
              : null}
            <p role="status" className={styles.status}>
              {status === "idle" ? null : t(STATUS_MESSAGE[status])}
            </p>
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
