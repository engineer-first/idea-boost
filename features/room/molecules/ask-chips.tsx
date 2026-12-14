"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { visibleAskChips } from "../logic/board-ask";

export type AskChip = { key: string; label: string };

// 並べる札の数。これを超えたら残りを「+n」でまとめる。
const MAX_CHIPS = 4;

/** 頼む欄に並べる、選んだ物（AI に渡すもの）の札。札の × で 1 つずつ外す。 */
export function AskChips({
  chips,
  onRemove,
  disabled = false,
}: {
  chips: readonly AskChip[];
  onRemove: (key: string) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("app.boardAsk");
  const { shown, rest } = visibleAskChips(chips, MAX_CHIPS);
  return (
    <ul aria-label={t("label")} className="flex min-w-0 flex-wrap gap-1.5">
      {shown.map((chip) => (
        <li
          key={chip.key}
          className="flex h-7 max-w-40 items-center gap-0.5 rounded-full bg-secondary pr-0.5 pl-2.5 text-sm text-secondary-foreground"
        >
          <span className="truncate">{chip.label}</span>
          <button
            type="button"
            aria-label={t("remove", { item: chip.label })}
            disabled={disabled}
            onClick={() => onRemove(chip.key)}
            className="flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </li>
      ))}
      {rest > 0 ? (
        <li
          aria-label={t("rest", { count: rest })}
          className="flex h-7 items-center rounded-full bg-secondary px-2.5 text-sm text-secondary-foreground tabular-nums"
        >
          <span aria-hidden="true">+{rest}</span>
        </li>
      ) : null}
    </ul>
  );
}
