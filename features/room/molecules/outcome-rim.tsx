"use client";
import {
  ClipboardList,
  Download,
  Ellipsis,
  type LucideIcon,
  PanelsTopLeft,
  ScrollText,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CanvasBounds } from "../logic/canvas-camera";
import type { NextPathKey, NextPathTag } from "../logic/outcome-rim";

// 盤面の物として置く札の形。次の道の札と「次の一歩と検証の道具」の札で同じにする。
const BOARD_TAG_CLASS =
  "absolute flex items-center gap-3 rounded-lg border border-line-strong bg-background px-5 text-lg font-bold text-foreground shadow-tool hover:border-primary hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-ring disabled:border-dashed disabled:text-muted-foreground disabled:shadow-none";

// 板のパン・範囲選択・頼む欄を閉じる操作へ押下を渡さない。
const KEEP_BOARD = {
  "data-graph-keep": "",
  "data-board-ask": "",
  onPointerDown: (event: { stopPropagation: () => void }) =>
    event.stopPropagation(),
};

export type OutcomeRimProps = {
  /** 台紙の範囲（板の座標）。成果の物の広がりに合わせて、呼ぶ側が決める。 */
  bounds: CanvasBounds;
  disabled?: boolean;
  /** つまみの … から、今ある保存・共有を開く。 */
  onOpenExport: () => void;
};

/**
 * 続きの盤面で、成果の物の下に敷く薄い台紙。濃い線で囲まず（淡い縁だけ）、左上に地図と同じ名前「成果」のつまみを付ける。
 * 台紙は押せず（下の盤面の操作を邪魔しない）、つまみの … だけを押せる。
 */
export function OutcomeRim({
  bounds,
  disabled = false,
  onOpenExport,
}: OutcomeRimProps) {
  const tAreas = useTranslations("app.boardMinimap.areas");
  const tOutcome = useTranslations("app.roomOutcome");
  return (
    <div
      data-testid="outcome-rim"
      className="pointer-events-none absolute rounded-xl border border-primary-soft bg-primary-soft/50"
      style={{
        left: bounds.x,
        top: bounds.y,
        width: bounds.width,
        height: bounds.height,
      }}
    >
      <div className="absolute -top-5 left-5 flex items-center gap-1 rounded-full border border-primary-soft bg-background py-0.5 pr-1 pl-3 text-base font-bold text-primary-strong">
        {tAreas("outcome")}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-label={tOutcome("save")}
          title={tOutcome("save")}
          className="pointer-events-auto rounded-full"
          {...KEEP_BOARD}
          onClick={onOpenExport}
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

export const NEXT_PATH_ICONS: Record<NextPathKey, LucideIcon> = {
  take: Download,
  mockup: PanelsTopLeft,
  prd: ScrollText,
};

export type NextPathTagsProps = {
  /** 出す札と置き場所（板の座標）。使い始めた道の札は呼ぶ側が外す。 */
  tags: readonly NextPathTag[];
  disabled?: boolean;
  onSelect: (key: NextPathKey) => void;
};

/** 成果の台紙のそばに並べる、次の道の札。盤面の物として置き、押すとその道へ進む。 */
export function NextPathTags({
  tags,
  disabled = false,
  onSelect,
}: NextPathTagsProps) {
  const t = useTranslations("app.boardMinimap.nextPath");
  return (
    <>
      {tags.map(({ key, bounds }) => {
        const Icon = NEXT_PATH_ICONS[key];
        return (
          <button
            key={key}
            type="button"
            // 持って帰るはブラウザの中で済むので、つながっていなくても押せる。
            disabled={disabled && key !== "take"}
            data-next-path={key}
            className={cn(BOARD_TAG_CLASS, "whitespace-nowrap")}
            style={{
              left: bounds.x,
              top: bounds.y,
              width: bounds.width,
              height: bounds.height,
            }}
            {...KEEP_BOARD}
            onClick={() => onSelect(key)}
          >
            <Icon aria-hidden="true" className="size-7 shrink-0 text-primary" />
            {t(key)}
          </button>
        );
      })}
    </>
  );
}

export type OutcomeToolsCardProps = {
  /** 置き場所（板の座標）。台紙の中、成果の物の下。 */
  bounds: CanvasBounds;
  onOpen: () => void;
};

/** 台紙の中に置く、成果の画面の「次の一歩と検証の道具」を開く札。中身は成果の画面と同じ部品で開く。 */
export function OutcomeToolsCard({ bounds, onOpen }: OutcomeToolsCardProps) {
  const t = useTranslations("app.roomOutcome");
  return (
    <button
      type="button"
      data-outcome-tools=""
      className={cn(BOARD_TAG_CLASS, "text-left leading-tight")}
      style={{
        left: bounds.x,
        top: bounds.y,
        width: bounds.width,
        height: bounds.height,
      }}
      {...KEEP_BOARD}
      onClick={onOpen}
    >
      <ClipboardList
        aria-hidden="true"
        className="size-7 shrink-0 text-primary"
      />
      {/* 英語など長い言語では 2 行に折り返し、札の枠に収める。 */}
      <span className="line-clamp-2 min-w-0">{t("tools")}</span>
    </button>
  );
}
