"use client";

import { Check, CircleAlert, Copy, History } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { OutcomeItemKey } from "@/contracts/canvas-continuation";
import type { NextStep } from "@/contracts/outcome-follow-through";
import { NEXT_STEPS_PICK_KEY, OUTCOME_MAP_PICK_KEY } from "../logic/board-ask";
import type { OutcomeItemRect } from "../logic/continuation-outcome-layout";
import { formatStepDue } from "../logic/follow-through";
import { formatOutcomeMapMarkdown } from "../logic/outcome-map";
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
  /** 選んでいる札（選んだ物から AI に頼む）。 */
  selected?: ReadonlySet<OutcomeItemKey>;
  /** 渡すと見出しを押して札を選べる。 */
  onSelect?: (item: OutcomeItemKey, add: boolean, keyboard: boolean) => void;
  /** 渡すと、まとめマップの札の見出しから検討の経緯（成果の場面）を開ける。 */
  onOpenHistory?: () => void;
};

const NOTHING_SELECTED: ReadonlySet<OutcomeItemKey> = new Set();

/**
 * 続きのキャンバスに置く、元の成果のまとめマップと次に試すことの札。どちらも読むだけで、
 * 中身は元の成果の画面と同じ（直すのは成果の画面で行う）。次に試すことの担当の名前は札に出さない。
 * 見出しを引きずって動かす。
 */
export function ContinuationOutcomeLayer({
  rects,
  outcome,
  alternatives,
  steps,
  disabled = false,
  getZoom,
  onMove,
  selected = NOTHING_SELECTED,
  onSelect,
  onOpenHistory,
}: ContinuationOutcomeLayerProps) {
  const t = useTranslations("app.continuationOutcome");
  const tMap = useTranslations("app.outcomeMap");
  const tOutcome = useTranslations("app.roomOutcome");
  const tDetail = useTranslations("app.completedRoomDetail");
  const statusT = useTranslations("app.followThrough.steps.status");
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
          pickKey={OUTCOME_MAP_PICK_KEY}
          selected={selected.has("map")}
          action={
            <div className="flex items-center">
              <MapCopyButton
                markdown={formatOutcomeMapMarkdown(
                  outcome,
                  alternatives?.status === "loaded"
                    ? (alternatives.data ?? null)
                    : null,
                  locale,
                )}
              />
              {onOpenHistory ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  aria-label={tDetail("historyToggle")}
                  title={tDetail("historyToggle")}
                  disabled={disabled}
                  onClick={onOpenHistory}
                >
                  <History aria-hidden="true" />
                </Button>
              ) : null}
            </div>
          }
          onSelect={
            onSelect
              ? (add, keyboard) => onSelect("map", add, keyboard)
              : undefined
          }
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
      ) : null}
    </>
  );
}

/** まとめマップの札の見出しから、成果の画面と同じ Markdown をコピーする。結果は形（アイコン）で返す。 */
function MapCopyButton({ markdown }: { markdown: string }) {
  const t = useTranslations("app.outcomeMap");
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const label =
    copy === "copied"
      ? t("copiedShort")
      : copy === "failed"
        ? t("copyFailedShort")
        : t("copyMarkdown");
  const Icon =
    copy === "copied" ? Check : copy === "failed" ? CircleAlert : Copy;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-lg"
      aria-label={label}
      title={label}
      onClick={() => {
        navigator.clipboard.writeText(markdown).then(
          () => setCopy("copied"),
          () => setCopy("failed"),
        );
      }}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}
