"use client";

import {
  FerrisWheel,
  Fish,
  Globe,
  Library,
  type LucideIcon,
  Pill,
  Plane,
  RefreshCw,
  Swords,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  OTHER_INDUSTRIES,
  type OtherIndustry,
} from "../logic/other-industries-content";
import type { WritingAidDraft } from "../logic/use-writing-aid-draft";
import { WritingAid } from "./writing-aid";
import aidStyles from "./writing-aid.module.css";
import { WritingAidNote } from "./writing-aid-note";

const ICONS: Record<OtherIndustry, LucideIcon> = {
  sushi: Fish,
  themePark: FerrisWheel,
  rpg: Swords,
  airport: Plane,
  library: Library,
  pharmacy: Pill,
};

/** 「ほかの業界の工夫を見る」。確かめた事実を 1 つずつ見て、自分たちの問いに当てはめた案を人が書く（AI は使わない）。 */
export function OtherIndustriesAid({ draft }: { draft: WritingAidDraft }) {
  const t = useTranslations("app.otherIndustries");
  // 型は ID ごとに事実の数が違うので、ここだけ文字のキーで引く。
  const translate = t as (key: string) => string;
  const factId = useId();
  const [chosen, setChosen] = useState<OtherIndustry | null>(null);
  const [index, setIndex] = useState(0);
  const world = OTHER_INDUSTRIES.find(({ id }) => id === chosen);
  return (
    <WritingAid name={t("name")} icon={<Globe aria-hidden="true" />}>
      {/* 左に決定の欄が並ぶ幅では面が狭くなるので、画面でなく面の幅で並びを替える。 */}
      <div className="@container flex flex-col gap-2.5">
        <div className="grid grid-cols-3 gap-2 @2xl:grid-cols-6">
          {OTHER_INDUSTRIES.map(({ id }) => {
            const Icon = ICONS[id];
            return (
              <button
                key={id}
                type="button"
                aria-pressed={chosen === id}
                onClick={() => {
                  if (chosen === id) return;
                  setChosen(id);
                  setIndex(0);
                }}
                className={cn(
                  "flex items-center justify-center gap-2 rounded-xl bg-secondary text-sm transition-[background-color,scale] outline-none hover:bg-primary-soft focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-95",
                  world ? "h-12" : "h-[84px] flex-col",
                  chosen === id &&
                    "bg-primary-soft font-bold text-primary-strong",
                )}
              >
                <Icon
                  aria-hidden="true"
                  className={world ? "size-5" : "size-7"}
                />
                {translate(`worlds.${id}.name`)}
              </button>
            );
          })}
        </div>
        {world ? (
          <div className="flex flex-col gap-4 @2xl:flex-row @2xl:gap-6">
            <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-xl bg-secondary px-4 py-3">
              <p className="text-sm font-bold">
                {t("of", { world: translate(`worlds.${world.id}.name`) })}
              </p>
              {/* 「ほかの事実」を押した人に、替わった事実を読み上げる。 */}
              <div aria-live="polite" className="flex-1">
                <p
                  id={factId}
                  key={`${world.id}-${index}`}
                  className={cn(
                    aidStyles.rise,
                    "text-lg leading-relaxed font-bold [word-break:auto-phrase]",
                  )}
                >
                  {translate(`worlds.${world.id}.facts.${world.facts[index]}`)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                className="-ml-2 h-10 self-start max-sm:h-11"
                onClick={() => setIndex((index + 1) % world.facts.length)}
              >
                <RefreshCw aria-hidden="true" />
                {t("more")}
              </Button>
            </div>
            <WritingAidNote
              ask={t("ask")}
              describedBy={factId}
              focusKey={world.id}
              draft={draft}
            />
          </div>
        ) : null}
      </div>
    </WritingAid>
  );
}
