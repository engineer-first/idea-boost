"use client";

import {
  BookOpen,
  Footprints,
  Laptop,
  type LucideIcon,
  MoonStar,
  Rewind,
  Shirt,
  Sunrise,
  TrainFront,
  Utensils,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { type CSSProperties, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { cn } from "@/lib/utils";
import {
  DAY_EVENTS,
  DAY_SCENES,
  type DayEvent,
  type DayScene,
} from "../logic/day-review-content";
import type { WritingAidDraft } from "../logic/use-writing-aid-draft";
import styles from "./day-review-aid.module.css";
import { WritingAid } from "./writing-aid";
import aidStyles from "./writing-aid.module.css";
import { WritingAidNote } from "./writing-aid-note";

const SCENE_ICONS: Record<DayScene, LucideIcon> = {
  wake: Sunrise,
  prepare: Shirt,
  commute: TrainFront,
  morning: BookOpen,
  noon: Utensils,
  afternoon: Laptop,
  wayHome: Footprints,
  night: MoonStar,
};
const MAX_MARKS = 3;
type Selection = { scene: DayScene; event: DayEvent | null };

/** 「1日をふり返る」。困りごとが思いつかない人が、1 日の場面をたどって自分の困りごとを思い出す（AI は使わない）。 */
export function DayReviewAid({ draft }: { draft: WritingAidDraft }) {
  const t = useTranslations("app.dayReview");
  const [selection, setSelection] = useState<Selection | null>(null);
  const latestSelectionRef = useRef<Selection | null>(null);
  const select = (next: Selection) => {
    latestSelectionRef.current = next;
    setSelection(next);
  };
  const scene = selection?.scene ?? null;
  const event = selection?.event ?? null;
  const [pasted, setPasted] = useState<Partial<Record<DayScene, number>>>({});
  const selectedSceneRef = useRef<HTMLButtonElement>(null);
  return (
    <WritingAid name={t("name")} icon={<Rewind aria-hidden="true" />}>
      <div className="flex flex-col gap-2.5">
        <div
          className={cn(
            styles.day,
            "grid grid-cols-4 rounded-xl p-1.5 sm:grid-cols-8",
          )}
        >
          {DAY_SCENES.map((item, index) => {
            const Icon = SCENE_ICONS[item];
            return (
              <button
                key={item}
                ref={scene === item ? selectedSceneRef : undefined}
                type="button"
                aria-pressed={scene === item}
                style={{ "--i": index } as CSSProperties}
                onClick={() => select({ scene: item, event: null })}
                className={cn(
                  "relative flex h-[54px] flex-col items-center justify-center gap-1 rounded-lg text-sm transition-colors outline-none hover:bg-card/60 focus-visible:ring-3 focus-visible:ring-ring/50",
                  scene === item &&
                    "bg-card font-bold shadow-tool hover:bg-card",
                )}
              >
                <Icon aria-hidden="true" className="size-5" />
                {t(`scenes.${item}.name`)}
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-2.5 flex flex-col gap-0.5"
                >
                  {Array.from(
                    { length: Math.min(pasted[item] ?? 0, MAX_MARKS) },
                    (_, mark) => (
                      <span
                        // biome-ignore lint/suspicious/noArrayIndexKey: 増えるだけで並び替わらない印。
                        key={mark}
                        className={cn(
                          aidStyles.noteIn,
                          "size-2.5 rounded-[1px] shadow-sm",
                        )}
                        style={{
                          backgroundColor:
                            NOTE_COLOR_STYLES[draft.color ?? "yellow"]
                              .backgroundColor,
                        }}
                      />
                    ),
                  )}
                </span>
              </button>
            );
          })}
        </div>
        {scene === null ? (
          <h2 className="py-1 text-center text-lg font-bold">
            {t("pickScene")}
          </h2>
        ) : (
          <div className="flex flex-wrap gap-x-10 gap-y-4 sm:min-h-[150px]">
            <div
              key={scene}
              className={cn(
                aidStyles.rise,
                "flex shrink-0 flex-col gap-3 max-sm:w-full",
              )}
            >
              <p className="font-bold">
                {t("pickEvent", { scene: t(`scenes.${scene}.name`) })}
              </p>
              <div className="grid grid-cols-2 gap-2 sm:w-64">
                {DAY_EVENTS.map((item) => (
                  <Button
                    key={item}
                    type="button"
                    variant="secondary"
                    aria-pressed={event === item}
                    className={cn(
                      "h-10 rounded-full px-4 text-sm max-sm:h-11",
                      event === item &&
                        "bg-primary-soft font-bold text-primary-strong hover:bg-primary-soft",
                    )}
                    onClick={() => select({ scene, event: item })}
                  >
                    {t(`events.${item}.name`)}
                  </Button>
                ))}
              </div>
            </div>
            {event === null ? null : (
              <WritingAidNote
                ask={t(`events.${event}.ask`, {
                  scene: t(`scenes.${scene}.name`),
                })}
                cue={t("cue", { cue: t(`scenes.${scene}.cue`) })}
                draft={draft}
                onPasted={(writing) => {
                  setPasted((counts) => ({
                    ...counts,
                    [scene]: (counts[scene] ?? 0) + 1,
                  }));
                  // 保存を待つ間に選び直していたら、その選択も書く所も動かさない。
                  if (latestSelectionRef.current !== selection) return;
                  select({ scene, event: null });
                  // 付箋の欄が消えるので、続けて場面を選べる所へ戻す。ほかを書いている人の邪魔はしない。
                  if (writing)
                    selectedSceneRef.current?.focus({ preventScroll: true });
                }}
              />
            )}
          </div>
        )}
      </div>
    </WritingAid>
  );
}
