"use client";

import { useLocale, useTranslations } from "next-intl";
import type { OutcomeItemKey } from "@/contracts/canvas-continuation";
import type { NextStep } from "@/contracts/outcome-follow-through";
import { NEXT_STEPS_PICK_KEY } from "../logic/board-ask";
import type { OutcomeItemRect } from "../logic/continuation-outcome-layout";
import { formatStepDue } from "../logic/follow-through";
import { BoardItemCard } from "../molecules/board-item-card";

export type ContinuationOutcomeLayerProps = {
  /** 出す札の位置と大きさ。無い札は出さない。 */
  rects: ReadonlyMap<OutcomeItemKey, OutcomeItemRect>;
  steps: readonly NextStep[];
  disabled?: boolean;
  getZoom: () => number;
  onMove: (item: OutcomeItemKey, x: number, y: number) => void;
  /** 選んでいる札（選んだ物から AI に頼む）。 */
  selected?: ReadonlySet<OutcomeItemKey>;
  /** 渡すと見出しを押して札を選べる。 */
  onSelect?: (item: OutcomeItemKey, add: boolean, keyboard: boolean) => void;
};

const NOTHING_SELECTED: ReadonlySet<OutcomeItemKey> = new Set();

/**
 * 続きのキャンバスに置く、元の成果の次に試すことの札。読むだけで、中身は元の成果の画面と同じ
 * （直すのは「次の一歩と検証の道具」で行う）。担当の名前は札に出さない。見出しを引きずって動かす。
 * 決めた内容は重ねた決定の札（molecules/continuation-cards.tsx）が示すので、まとめマップの札は置かない。
 */
export function ContinuationOutcomeLayer({
  rects,
  steps,
  disabled = false,
  getZoom,
  onMove,
  selected = NOTHING_SELECTED,
  onSelect,
}: ContinuationOutcomeLayerProps) {
  const t = useTranslations("app.continuationOutcome");
  const tOutcome = useTranslations("app.roomOutcome");
  const statusT = useTranslations("app.followThrough.steps.status");
  const locale = useLocale() === "en" ? "en" : "ja";
  const next = rects.get("nextSteps");
  const nextTitle = tOutcome("nextSteps");
  if (!next || steps.length === 0) return null;
  return (
    <BoardItemCard
      {...next}
      title={nextTitle}
      moveLabel={t("move", { item: nextTitle })}
      disabled={disabled}
      getZoom={getZoom}
      onMove={(x, y) => onMove("nextSteps", x, y)}
      pickKey={NEXT_STEPS_PICK_KEY}
      selected={selected.has("nextSteps")}
      onSelect={
        onSelect
          ? (add, keyboard) => onSelect("nextSteps", add, keyboard)
          : undefined
      }
    >
      <ul className="space-y-3">
        {steps.map((step) => (
          <li key={step.id} className="flex items-start gap-2 text-sm">
            <span className="min-w-0 flex-1 leading-6 break-words">
              {/* 盤面の札には担当の名前を出さない（名前は成果の画面で見る）。 */}
              {step.due
                ? t("step", {
                    date: formatStepDue(step.due, locale),
                    action: step.action,
                  })
                : step.action}
            </span>
            <span className="shrink-0 rounded-full border border-border px-2 text-xs leading-6 text-muted-foreground">
              {statusT(step.status)}
            </span>
          </li>
        ))}
      </ul>
    </BoardItemCard>
  );
}
