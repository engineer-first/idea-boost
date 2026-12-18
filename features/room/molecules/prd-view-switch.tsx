"use client";

import { Maximize2, PanelRight, StickyNote } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";

/** PRD の開き方。盤面の上の札・盤面の横・全画面。どれも同じ 1 つの文書を開く。 */
export type PrdView = "board" | "side" | "full";

const ICONS = { board: StickyNote, side: PanelRight, full: Maximize2 };

/**
 * いまの開き方から、ほかの開き方へ 1 回で移るボタン。文言は足さず印にし、名前は読み上げと指したときに出す。
 * スマホ縦は横に並べられないので、横は出さない。
 */
export function PrdViewSwitch({
  current,
  onChange,
  sideAvailable = true,
}: {
  current: PrdView;
  onChange: (view: PrdView) => void;
  sideAvailable?: boolean;
}) {
  const t = useTranslations("app.prdCard.views");
  const views = (["board", "side", "full"] as const).filter(
    (view) => view !== current && (view !== "side" || sideAvailable),
  );
  return (
    <div className="flex items-center gap-1">
      {views.map((view) => {
        const Icon = ICONS[view];
        return (
          <Hint key={view} label={t(view)}>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="min-h-11 min-w-11"
              aria-label={t(view)}
              onClick={() => onChange(view)}
            >
              <Icon aria-hidden="true" />
            </Button>
          </Hint>
        );
      })}
    </div>
  );
}
