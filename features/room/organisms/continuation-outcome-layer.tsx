"use client";

import { useLocale, useTranslations } from "next-intl";
import type { OutcomeItemKey } from "@/contracts/canvas-continuation";
import type { NextStep } from "@/contracts/outcome-follow-through";
import type { OutcomeItemRect } from "../logic/continuation-outcome-layout";
import { formatStepDue } from "../logic/follow-through";
import type { RoomOutcome } from "../logic/outcome-text";
import { BoardItemCard } from "../molecules/board-item-card";
import {
  OutcomeMap,
  type OutcomeMapAlternativesState,
} from "../molecules/outcome-map";

export type ContinuationOutcomeLayerProps = {
  /** 出す札の位置と大きさ。無い札は出さない。 */
  rects: ReadonlyMap<OutcomeItemKey, OutcomeItemRect>;
  outcome: RoomOutcome | null;
  alternatives?: OutcomeMapAlternativesState;
  steps: readonly NextStep[];
  disabled?: boolean;
  getZoom: () => number;
  onMove: (item: OutcomeItemKey, x: number, y: number) => void;
};

/**
 * 続きのキャンバスに置く、元の成果のまとめマップと次に試すことの札。どちらも読むだけで、
 * 中身は元の成果の画面と同じ（直すのは成果の画面で行う）。見出しを引きずって動かす。
 */
export function ContinuationOutcomeLayer({
  rects,
  outcome,
  alternatives,
  steps,
  disabled = false,
  getZoom,
  onMove,
}: ContinuationOutcomeLayerProps) {
  const t = useTranslations("app.continuationOutcome");
  const tMap = useTranslations("app.outcomeMap");
  const tOutcome = useTranslations("app.roomOutcome");
  const stepT = useTranslations("app.followThrough.steps");
  const locale = useLocale() === "en" ? "en" : "ja";
  const map = rects.get("map");
  const next = rects.get("nextSteps");
  const mapTitle = tMap("title");
  const nextTitle = tOutcome("nextSteps");
  return (
    <>
      {map && outcome ? (
        <BoardItemCard
          {...map}
          title={mapTitle}
          moveLabel={t("move", { item: mapTitle })}
          disabled={disabled}
          getZoom={getZoom}
          onMove={(x, y) => onMove("map", x, y)}
        >
          <OutcomeMap
            outcome={outcome}
            alternatives={alternatives}
            variant="board"
          />
        </BoardItemCard>
      ) : null}
      {next && steps.length > 0 ? (
        <BoardItemCard
          {...next}
          title={nextTitle}
          moveLabel={t("move", { item: nextTitle })}
          disabled={disabled}
          getZoom={getZoom}
          onMove={(x, y) => onMove("nextSteps", x, y)}
        >
          <ul className="space-y-3">
            {steps.map((step) => (
              <li key={step.id} className="flex items-start gap-2 text-sm">
                <span className="min-w-0 flex-1 leading-6 break-words">
                  {step.due
                    ? stepT("intention", {
                        date: formatStepDue(step.due, locale),
                        owner: step.owner,
                        action: step.action,
                      })
                    : stepT("exportIntentionNoDate", {
                        owner: step.owner,
                        action: step.action,
                      })}
                </span>
                <span className="shrink-0 rounded-full border border-border px-2 text-xs leading-6 text-muted-foreground">
                  {stepT(`status.${step.status}`)}
                </span>
              </li>
            ))}
          </ul>
        </BoardItemCard>
      ) : null}
    </>
  );
}
