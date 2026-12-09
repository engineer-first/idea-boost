"use client";

import { ChevronDown, Stamp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import styles from "./free-board-next-menu.module.css";

export type FreeBoardNextMenuProps = {
  // 決定へ進めないとき（付箋が無い・予告中・つながっていない）は押せない。
  disabled: boolean;
  // 決定へ進む予告を出す。進むかどうかは全員が「まって！」で止められる予告で決まる。
  // 投票は板の上の「投票」でいつでもできるので、ここからはステップとして通らない。
  onVote: () => void;
};

// フリーボードの左上の札の「次にすること」。出しきった付箋から、1 つに決める決定へつなぐ。
// 次にできることを足すときは、この中に並べる。
export function FreeBoardNextMenu({
  disabled,
  onVote,
}: FreeBoardNextMenuProps) {
  const t = useTranslations("app.freeBoard.next");
  const [open, setOpen] = useState(false);
  const hintId = useId();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={open ? "secondary" : "ghost"}
          size="sm"
          // 札の高さいっぱいに並べ、札の左側（フリーボード）とつなげる。
          className="h-auto self-stretch rounded-s-none rounded-e-xl px-3 text-sm font-bold"
        >
          {t("menu")}
          <ChevronDown aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" className={styles.menu}>
        <button
          type="button"
          className={styles.item}
          disabled={disabled}
          aria-label={t("vote")}
          aria-describedby={hintId}
          onClick={() => {
            setOpen(false);
            onVote();
          }}
        >
          <span aria-hidden="true" className={styles.icon}>
            <Stamp />
          </span>
          <span className={styles.text}>
            <span className={styles.label}>{t("vote")}</span>
            <span id={hintId} className={styles.hint}>
              {t("voteHint")}
            </span>
          </span>
        </button>
      </PopoverContent>
    </Popover>
  );
}
