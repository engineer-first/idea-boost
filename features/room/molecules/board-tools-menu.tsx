"use client";

import {
  Check,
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
import {
  BOARD_FEATURE_NAMES,
  type BoardFeatures,
  isBoardFeatureOn,
} from "@/contracts/board-features";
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
  features: BoardFeatures;
  disabled: boolean;
  onChange: (features: BoardFeatures) => void;
  // 板の付箋を文字にしてコピーする。自分の AI や議事録へ貼るため。失敗したら reject する。
  onCopyText?: () => Promise<void>;
  // 盤面全体を見たままの PDF・画像にして保存する。失敗したら reject する。
  onExport?: (format: BoardExportFormat) => Promise<void>;
  // 道具の列のほかのボタンと同じ大きさにするクラス。
  buttonClassName?: string;
};

// 道具の列の最後の「…」。ふだん使わない切り替え（使う道具のオン・オフ）をしまう。
// 道具を足したときも、常に出すほどではないものはここに入れる。
export function BoardToolsMenu({
  features,
  disabled,
  onChange,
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
        {/* 項目は少なく Tab で回れるので、矢印キーで動く menu ではなく checkbox の組にする。
            Popover の中身は dialog なので、開いている間は盤面のキー操作が止まる。 */}
        <fieldset className={styles.group}>
          <legend className={styles.heading}>{t("legend")}</legend>
          {BOARD_FEATURE_NAMES.map((feature) => (
            <label
              key={feature}
              className={styles.item}
              data-disabled={disabled || undefined}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={isBoardFeatureOn(features, feature)}
                disabled={disabled}
                onChange={() =>
                  onChange({
                    ...features,
                    [feature]: !isBoardFeatureOn(features, feature),
                  })
                }
              />
              <span aria-hidden="true" className={styles.check}>
                {isBoardFeatureOn(features, feature) ? <Check /> : null}
              </span>
              {t(feature)}
            </label>
          ))}
        </fieldset>
        {onCopyText || onExport ? (
          <>
            <hr className={styles.separator} />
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
