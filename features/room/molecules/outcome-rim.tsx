"use client";
import {
  ClipboardList,
  Download,
  Ellipsis,
  History,
  type LucideIcon,
  PanelsTopLeft,
  ScrollText,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { CanvasBounds } from "../logic/canvas-camera";
import type { NextPathKey, NextPathTag } from "../logic/outcome-rim";
import { OutcomeMapCopyButton } from "./outcome-map-copy-button";

// 盤面の物として置く札の形。
// 札は盤面に浮いた道具なので、枠を付けず影で浮かせる。押せない間だけ破線の枠にする（DESIGN.md「ボタン」）。
const BOARD_TAG_CLASS =
  "absolute flex items-center gap-3 rounded-lg border border-transparent bg-background px-5 text-lg font-bold text-foreground shadow-tool hover:bg-primary-soft focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:border-dashed disabled:border-line-strong disabled:text-muted-foreground disabled:shadow-none";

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
  /** つまみの小さな入口から「次の一歩と検証の道具」を開く。開けない人には渡さない（入口を出さない）。 */
  onOpenTools?: () => void;
  /** 渡すと、つまみからまとめマップの Markdown（決めた内容と、ほかに出た案）をコピーできる。 */
  copyMarkdown?: string;
  /** 渡すと、つまみから検討の経緯（成果の場面）を開ける。 */
  onOpenHistory?: () => void;
};

/**
 * 続きの盤面で、成果の物の下に敷く薄い台紙。濃い線で囲まず（淡い縁だけ）、左上に地図と同じ名前「成果」のつまみを付ける。
 * 台紙は押せず（下の盤面の操作を邪魔しない）、つまみのボタンだけを押せる。
 * 「次の一歩と検証の道具」は主役（成果・モックアップ・PRD）ではないので、台紙の中に札で置かず、つまみのアイコンに畳む。
 * まとめのコピーと検討の経緯も、台紙の中に札を置かず、つまみのアイコンから使う（台紙の主役は重ねた決定の札）。
 */
export function OutcomeRim({
  bounds,
  disabled = false,
  onOpenExport,
  onOpenTools,
  copyMarkdown,
  onOpenHistory,
}: OutcomeRimProps) {
  const tAreas = useTranslations("app.boardMinimap.areas");
  const tOutcome = useTranslations("app.roomOutcome");
  const tDetail = useTranslations("app.completedRoomDetail");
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
        {onOpenTools ? (
          <Hint label={tOutcome("tools")}>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={tOutcome("tools")}
              className="pointer-events-auto rounded-full"
              {...KEEP_BOARD}
              onClick={onOpenTools}
            >
              <ClipboardList aria-hidden="true" />
            </Button>
          </Hint>
        ) : null}
        {copyMarkdown !== undefined ? (
          <OutcomeMapCopyButton
            markdown={copyMarkdown}
            button={{
              size: "icon",
              className: "pointer-events-auto rounded-full",
              ...KEEP_BOARD,
            }}
          />
        ) : null}
        {onOpenHistory ? (
          <Hint label={tDetail("historyToggle")}>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={disabled}
              aria-label={tDetail("historyToggle")}
              className="pointer-events-auto rounded-full"
              {...KEEP_BOARD}
              onClick={onOpenHistory}
            >
              <History aria-hidden="true" />
            </Button>
          </Hint>
        ) : null}
        <Hint label={tOutcome("save")}>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={disabled}
            aria-label={tOutcome("save")}
            className="pointer-events-auto rounded-full"
            {...KEEP_BOARD}
            onClick={onOpenExport}
          >
            <Ellipsis aria-hidden="true" />
          </Button>
        </Hint>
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
  /** 出す札と置き場所（板の座標）。 */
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
            className={cn(
              BOARD_TAG_CLASS,
              // 台紙の幅を 3 つで分けるので、絵を字の上に置いて字を大きく保つ。
              "flex-col justify-center gap-1 whitespace-nowrap px-1 text-xl [&:lang(en)]:text-lg",
            )}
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
