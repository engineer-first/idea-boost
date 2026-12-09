"use client";

import { Check, StickyNote } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  DEMO_NOTE_SET_IDS,
  DEMO_NOTE_SET_SIZES,
  type DemoNoteSetId,
} from "@/contracts/demo-notes";

export type DemoNotesButtonProps = {
  // 入れ終わったセット。二度は入れない。
  added: readonly DemoNoteSetId[];
  disabled: boolean;
  onAdd: (set: DemoNoteSetId) => void;
};

// 発表・レビュー用（URL に ?demo を付けたときだけ出る）。整理のステップで、
// 作り物の付箋のセットを盤面へまとめて入れる。選ぶとカードを閉じ、続けて「AI でグループ分け」を押せる。
export function DemoNotesButton({
  added,
  disabled,
  onAdd,
}: DemoNotesButtonProps) {
  const t = useTranslations("app.demoNotes");
  const [open, setOpen] = useState(false);
  const titleId = useId();
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-11 px-4 text-sm"
          disabled={disabled}
        >
          <StickyNote aria-hidden="true" />
          {t("label")}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        collisionPadding={16}
        aria-labelledby={titleId}
        className="flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2"
      >
        <h2 id={titleId} className="text-base font-bold">
          {t("title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
        <ul className="flex flex-col gap-2">
          {DEMO_NOTE_SET_IDS.map((set) => {
            const done = added.includes(set);
            return (
              <li key={set}>
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto w-full justify-between gap-2 py-2 text-left whitespace-normal"
                  disabled={done || disabled}
                  onClick={() => {
                    onAdd(set);
                    setOpen(false);
                  }}
                >
                  <span className="text-sm font-bold">{t(`sets.${set}`)}</span>
                  <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                    {done ? <Check aria-hidden="true" /> : null}
                    {done
                      ? t("added")
                      : t("count", { count: DEMO_NOTE_SET_SIZES[set] })}
                  </span>
                </Button>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
