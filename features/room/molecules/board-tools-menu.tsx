"use client";

import { Check, MoreHorizontal } from "lucide-react";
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
} from "@/contracts/board-features";
import styles from "./board-tools-menu.module.css";

export type BoardToolsMenuProps = {
  features: BoardFeatures;
  disabled: boolean;
  onChange: (features: BoardFeatures) => void;
  // 道具の列のほかのボタンと同じ大きさにするクラス。
  buttonClassName?: string;
};

// 道具の列の最後の「…」。ふだん使わない切り替え（使う道具のオン・オフ）をしまう。
// 道具を足したときも、常に出すほどではないものはここに入れる。
export function BoardToolsMenu({
  features,
  disabled,
  onChange,
  buttonClassName,
}: BoardToolsMenuProps) {
  const t = useTranslations("app.freeBoard.features");
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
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
        <div role="menu" aria-label={t("legend")}>
          <p className={styles.heading}>{t("legend")}</p>
          {BOARD_FEATURE_NAMES.map((feature) => (
            <button
              key={feature}
              type="button"
              role="menuitemcheckbox"
              aria-checked={features[feature]}
              disabled={disabled}
              className={styles.item}
              onClick={() =>
                onChange({ ...features, [feature]: !features[feature] })
              }
            >
              <span aria-hidden="true" className={styles.check}>
                {features[feature] ? <Check /> : null}
              </span>
              {t(feature)}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
