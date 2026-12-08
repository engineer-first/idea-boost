"use client";

import { Check, ClipboardCopy, MoreHorizontal } from "lucide-react";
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
import styles from "./board-tools-menu.module.css";

export type BoardToolsMenuProps = {
  features: BoardFeatures;
  disabled: boolean;
  onChange: (features: BoardFeatures) => void;
  // 板の付箋を文字にしてコピーする。自分の AI や議事録へ貼るため。失敗したら reject する。
  onCopyText?: () => Promise<void>;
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
  buttonClassName,
}: BoardToolsMenuProps) {
  const t = useTranslations("app.freeBoard.features");
  const [open, setOpen] = useState(false);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setCopy("idle");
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
        {onCopyText ? (
          <>
            <hr className={styles.separator} />
            <button
              type="button"
              className={styles.item}
              onClick={() => {
                onCopyText().then(
                  () => setCopy("copied"),
                  () => setCopy("failed"),
                );
              }}
            >
              <span aria-hidden="true" className={styles.icon}>
                <ClipboardCopy />
              </span>
              {t("copyText")}
            </button>
            <p role="status" className={styles.status}>
              {copy === "idle"
                ? null
                : t(copy === "copied" ? "copied" : "copyFailed")}
            </p>
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
