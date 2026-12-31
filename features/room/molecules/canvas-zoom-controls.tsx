"use client";

import {
  Hand,
  Highlighter,
  Maximize2,
  MessageCircle,
  Minus,
  MousePointer2,
  Pencil,
  Plus,
  Search,
  Vote,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import toolMotion from "@/components/ui/tool-motion.module.css";
import { Hint, TooltipProvider } from "@/components/ui/tooltip";
import type { BoardShapeKind } from "@/contracts/board-shape";
import type {
  BoardStrokeColor,
  BoardStrokeKind,
} from "@/contracts/board-stroke";
import type { CanvasTool } from "../logic/use-canvas-selection";
import { BoardShapeIcon } from "./board-shape-icon";
import {
  MoveHistoryControls,
  type MoveHistoryControlsProps,
} from "./move-history-controls";
import { TOOL_ICON_SCALE } from "./tool-icon-scale";

export type CanvasZoomControlsProps = {
  reactionControls?: (disabled: boolean) => ReactNode;
  moveHistory?: MoveHistoryControlsProps;
  showNavigationControls?: boolean;
  /** 左下のズームの列を出すか。続きのキャンバスでは右下の地図のそばに出すので出さない。 */
  showZoomBar?: boolean;
  interactionTool?: CanvasTool;
  onToolChange?: (tool: CanvasTool) => void;
  // フリーボードだけでペンを出す。流れに沿って進める画面には出さない。
  showPenTool?: boolean;
  // ペンの絵に映す、今選んでいるペンの種類と色。
  penKind?: BoardStrokeKind;
  penColor?: BoardStrokeColor;
  // フリーボードだけで文字・図形を出す（ペンと同じく、ペンを使う設定のとき）。
  showShapeTools?: boolean;
  // 図形の絵に映す、最後に使った形。
  shapeKind?: Exclude<BoardShapeKind, "text">;
  // フリーボードの投票。押すと投票モードに入り、もう一度押すと抜ける（FigJam の投票のように、いつでも）。
  showVoteTool?: boolean;
  voteToolActive?: boolean;
  onVoteToolToggle?: () => void;
  // 付箋のコメント（ADR 0070）。押すとコメントを書くモードに入り、もう一度押すと抜ける。
  // 書く・共有のステップ以外で出す。スマホ縦でも道具の列に出す。
  showCommentTool?: boolean;
  commentToolActive?: boolean;
  onCommentToolToggle?: () => void;
  // フリーボードの「AI でグループ分け」。受け取ったクラスでほかの道具と同じ大きさのボタンにし、
  // side の向きに案のカードを開く（縦の列は右、スマホ縦の横の列は上）。
  aiTool?: (buttonClassName: string, side: "top" | "right") => ReactNode;
  /** フリーボードの「画像」（画面のカードを置く）。 */
  imageTool?: (buttonClassName: string, side: "top" | "right") => ReactNode;
  /** 続きのキャンバスの「依頼文の雛形」（ADR 0047）。 */
  promptTool?: (buttonClassName: string, side: "top" | "right") => ReactNode;
  // スマホ縦のフリーボード。1 本指は盤面の移動に使うので選択・手のひらは出さず、
  // 押すたびに入る・やめるペンと「…」だけを出す。
  compactTools?: boolean;
  // 道具の列の最後の「…」。受け取ったクラスで、ほかの道具と同じ大きさのボタンにする。
  moreTools?: (buttonClassName: string) => ReactNode;
  toolDisabled?: boolean;
  zoom: number;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onZoomIn: () => void;
  onFitToNotes: () => void;
  /** 渡すと、ズームの列の最後に「付箋を探す」を出す。 */
  onSearchOpen?: () => void;
};

export function CanvasZoomControls({
  reactionControls,
  moveHistory,
  showNavigationControls = true,
  showZoomBar = true,
  interactionTool = "select",
  onToolChange,
  showPenTool = false,
  penKind = "pen",
  penColor,
  showShapeTools = false,
  shapeKind = "rect",
  showVoteTool = false,
  voteToolActive = false,
  onVoteToolToggle,
  showCommentTool = false,
  commentToolActive = false,
  onCommentToolToggle,
  aiTool,
  imageTool,
  promptTool,
  compactTools = false,
  moreTools,
  toolDisabled = false,
  zoom,
  onZoomOut,
  onResetZoom,
  onZoomIn,
  onFitToNotes,
  onSearchOpen,
}: CanvasZoomControlsProps) {
  const t = useTranslations("app.boardCanvas");
  // スマホ縦は視野と移動の操作を指（1 本指で動かす・ピンチ）に任せ、共有中のリアクションだけを残す。
  const reactions = reactionControls?.(toolDisabled);
  const showsCompactTools =
    compactTools && !showNavigationControls && onToolChange !== undefined;
  if (
    !showNavigationControls &&
    !moveHistory &&
    reactions == null &&
    !showsCompactTools
  )
    return null;
  const showsToolSwitch = showNavigationControls && onToolChange !== undefined;
  const hasStepTools = moveHistory !== undefined || reactions != null;
  // コメントを書くモードの間は、選択でなくコメントの道具を持っている形に見せる。
  const selectActive = interactionTool === "select" && !commentToolActive;
  // 「…」を置くフリーボードでは、道具の面に線を引かず影だけで浮かせる。
  const borderless = moreTools !== undefined;
  const surface = borderless ? "border-transparent" : "border-border";
  // 道具の列とズームの列はどちらも 44px 角のボタンにそろえる（#1681）。
  // スマホ縦は下部中央の操作とマップの場所を残すため、今までどおり 32px 角で 1 段に収める。
  const toolButton = `${toolMotion.button} size-11 [&_svg:not([class*='size-'])]:size-5 max-[639px]:size-8 max-[639px]:[&_svg:not([class*='size-'])]:size-4`;
  return (
    <TooltipProvider>
      {/* 案A（#1681）：選択・手のひらとステップの道具は左の縦の列、ズームは左下の横の列に分ける。
          ズームの位置はどのステップでも動かず、ステップで増える道具は縦の列の長さで分かる。
          スマホ縦は下部中央の操作の場所を残すため、道具を横にしてズームと同じ段に並べ、
          入りきらないときだけズームを下の段へ折り返す。 */}
      <div
        className="pointer-events-none flex flex-col items-start gap-2 max-[639px]:flex-row max-[639px]:flex-wrap max-[639px]:items-end max-[639px]:gap-1.5"
        data-testid="canvas-zoom-controls"
      >
        {showsCompactTools ? (
          <fieldset
            className={`board-hud pointer-events-auto relative flex items-center gap-1 rounded-xl border ${surface} bg-background p-1 shadow-tool`}
            data-testid="canvas-tool-bar"
            data-board-fit-side="left"
            aria-label={t("toolsLabel")}
          >
            {showPenTool ? (
              <Button
                type="button"
                variant={interactionTool === "pen" ? "secondary" : "ghost"}
                size="icon-sm"
                aria-label={t("penTool")}
                className={`${toolButton} relative`}
                aria-pressed={interactionTool === "pen"}
                data-pen-kind={penKind}
                disabled={toolDisabled}
                onClick={() =>
                  onToolChange?.(interactionTool === "pen" ? "select" : "pen")
                }
              >
                <PenToolIcon kind={penKind} color={penColor} />
              </Button>
            ) : null}
            {showShapeTools
              ? (["text", "shape"] as const).map((tool) => (
                  <Button
                    key={tool}
                    type="button"
                    variant={interactionTool === tool ? "secondary" : "ghost"}
                    size="icon-sm"
                    aria-label={t(tool === "text" ? "textTool" : "shapeTool")}
                    className={toolButton}
                    aria-pressed={interactionTool === tool}
                    data-shape-kind={tool === "shape" ? shapeKind : undefined}
                    disabled={toolDisabled}
                    onClick={() =>
                      onToolChange?.(interactionTool === tool ? "select" : tool)
                    }
                  >
                    <BoardShapeIcon
                      kind={tool === "text" ? "text" : shapeKind}
                    />
                  </Button>
                ))
              : null}
            {showVoteTool ? (
              <Button
                type="button"
                variant={voteToolActive ? "secondary" : "ghost"}
                size="icon-sm"
                aria-label={t("voteTool")}
                className={toolButton}
                aria-pressed={voteToolActive}
                disabled={toolDisabled}
                onClick={onVoteToolToggle}
              >
                <Vote
                  aria-hidden="true"
                  style={{ scale: TOOL_ICON_SCALE.vote }}
                />
              </Button>
            ) : null}
            {showCommentTool ? (
              <Button
                type="button"
                variant={commentToolActive ? "secondary" : "ghost"}
                size="icon-sm"
                aria-label={t("commentTool")}
                className={toolButton}
                aria-pressed={commentToolActive}
                disabled={toolDisabled}
                onClick={onCommentToolToggle}
              >
                <MessageCircle aria-hidden="true" />
              </Button>
            ) : null}
            {imageTool?.(toolButton, "top")}
            {promptTool?.(toolButton, "top")}
            {aiTool?.(toolButton, "top")}
            {moreTools?.(toolButton)}
          </fieldset>
        ) : null}
        {showsToolSwitch || hasStepTools ? (
          <fieldset
            className={`board-hud pointer-events-auto relative flex flex-col items-center gap-1 rounded-xl border ${surface} bg-background p-1 shadow-tool max-[639px]:flex-row`}
            data-testid="canvas-tool-bar"
            data-sharing-reaction-anchor=""
            data-board-fit-side="left"
            aria-label={t("toolsLabel")}
          >
            {showsToolSwitch ? (
              <>
                <Hint label={t("selectToolHint")} side="right">
                  <Button
                    type="button"
                    variant={selectActive ? "secondary" : "ghost"}
                    size="icon-sm"
                    aria-label={t("selectTool")}
                    className={toolButton}
                    aria-pressed={selectActive}
                    disabled={toolDisabled}
                    onClick={() => onToolChange("select")}
                  >
                    <MousePointer2
                      aria-hidden="true"
                      style={{ scale: TOOL_ICON_SCALE.select }}
                    />
                  </Button>
                </Hint>
                <Hint
                  label={t("handToolHint")}
                  side="right"
                  contentClassName="max-w-xs"
                >
                  <Button
                    type="button"
                    variant={interactionTool === "hand" ? "secondary" : "ghost"}
                    size="icon-sm"
                    aria-label={t("handTool")}
                    className={toolButton}
                    aria-pressed={interactionTool === "hand"}
                    disabled={toolDisabled}
                    onClick={() => onToolChange("hand")}
                  >
                    <Hand
                      aria-hidden="true"
                      style={{ scale: TOOL_ICON_SCALE.hand }}
                    />
                  </Button>
                </Hint>
                {showPenTool ? (
                  <Hint label={t("penToolHint")} side="right">
                    <Button
                      type="button"
                      variant={
                        interactionTool === "pen" ? "secondary" : "ghost"
                      }
                      size="icon-sm"
                      aria-label={t("penTool")}
                      className={`${toolButton} relative`}
                      aria-pressed={interactionTool === "pen"}
                      data-pen-kind={penKind}
                      disabled={toolDisabled}
                      onClick={() => onToolChange("pen")}
                    >
                      <PenToolIcon kind={penKind} color={penColor} />
                    </Button>
                  </Hint>
                ) : null}
                {showShapeTools
                  ? (["text", "shape"] as const).map((tool) => (
                      <Hint
                        key={tool}
                        label={t(tool === "text" ? "textTool" : "shapeTool")}
                        side="right"
                      >
                        <Button
                          type="button"
                          variant={
                            interactionTool === tool ? "secondary" : "ghost"
                          }
                          size="icon-sm"
                          aria-label={t(
                            tool === "text" ? "textTool" : "shapeTool",
                          )}
                          className={toolButton}
                          aria-pressed={interactionTool === tool}
                          data-shape-kind={
                            tool === "shape" ? shapeKind : undefined
                          }
                          disabled={toolDisabled}
                          onClick={() => onToolChange(tool)}
                        >
                          <BoardShapeIcon
                            kind={tool === "text" ? "text" : shapeKind}
                          />
                        </Button>
                      </Hint>
                    ))
                  : null}
                {showVoteTool ? (
                  <Hint label={t("voteToolHint")} side="right">
                    <Button
                      type="button"
                      variant={voteToolActive ? "secondary" : "ghost"}
                      size="icon-sm"
                      aria-label={t("voteTool")}
                      className={toolButton}
                      aria-pressed={voteToolActive}
                      disabled={toolDisabled}
                      onClick={onVoteToolToggle}
                    >
                      <Vote
                        aria-hidden="true"
                        style={{ scale: TOOL_ICON_SCALE.vote }}
                      />
                    </Button>
                  </Hint>
                ) : null}
                {showCommentTool ? (
                  <Hint label={t("commentToolHint")} side="right">
                    <Button
                      type="button"
                      variant={commentToolActive ? "secondary" : "ghost"}
                      size="icon-sm"
                      aria-label={t("commentTool")}
                      className={toolButton}
                      aria-pressed={commentToolActive}
                      disabled={toolDisabled}
                      onClick={onCommentToolToggle}
                    >
                      <MessageCircle aria-hidden="true" />
                    </Button>
                  </Hint>
                ) : null}
                {imageTool?.(toolButton, "right")}
                {promptTool?.(toolButton, "right")}
                {aiTool?.(toolButton, "right")}
              </>
            ) : null}
            {hasStepTools ? (
              <>
                {showsToolSwitch ? (
                  <span
                    aria-hidden="true"
                    className={`my-0.5 h-px w-7 max-[639px]:mx-0.5 max-[639px]:my-0 max-[639px]:h-5 max-[639px]:w-px ${borderless ? "" : "bg-border"}`}
                  />
                ) : null}
                {/* ステップによって出入りする道具。区切り線の下に足す。 */}
                <div
                  className="flex flex-col items-center gap-1 max-[639px]:flex-row [&_button]:size-11 [&_button_svg]:size-5 max-[639px]:[&_button]:size-8 max-[639px]:[&_button_svg]:size-4"
                  data-testid="canvas-step-tools"
                >
                  {reactions}
                  {moveHistory ? (
                    <MoveHistoryControls {...moveHistory} vertical />
                  ) : null}
                </div>
              </>
            ) : null}
            {/* ふだん使わない切り替えをしまう「…」。道具の列の最後に置く。 */}
            {showsToolSwitch ? moreTools?.(toolButton) : null}
          </fieldset>
        ) : null}
        {showNavigationControls && showZoomBar ? (
          <CanvasZoomBar
            borderless={borderless}
            zoom={zoom}
            disabled={toolDisabled}
            description={
              onToolChange ? t("navigationDescription") : t("zoomDescription")
            }
            onZoomOut={onZoomOut}
            onResetZoom={onResetZoom}
            onZoomIn={onZoomIn}
            onFitToNotes={onFitToNotes}
            onSearchOpen={onSearchOpen}
          />
        ) : null}
      </div>
    </TooltipProvider>
  );
}

export type CanvasZoomBarProps = {
  zoom: number;
  disabled?: boolean;
  /** 枠と区切り線を引かず、影と余白だけで見せる。 */
  borderless?: boolean;
  /** 読み上げで伝える、この列の操作の説明。 */
  description?: string;
  /** 「全体を表示」の名前。省くと付箋全体の表示として名付ける。 */
  fitLabel?: string;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onZoomIn: () => void;
  onFitToNotes: () => void;
  onSearchOpen?: () => void;
};

/** 縮小・倍率（押すと 100%）・拡大・全体を表示の横の列。左下のズームの列と右下の地図で使う。 */
export function CanvasZoomBar({
  zoom,
  disabled = false,
  borderless = false,
  description,
  fitLabel,
  onZoomOut,
  onResetZoom,
  onZoomIn,
  onFitToNotes,
  onSearchOpen,
}: CanvasZoomBarProps) {
  const t = useTranslations("app.boardCanvas");
  const searchText = useTranslations("app.boardSearch");
  const zoomPercent = `${Math.round(zoom * 100)}%`;
  const toolButton = `${toolMotion.button} size-11 [&_svg:not([class*='size-'])]:size-5 max-[639px]:size-8 max-[639px]:[&_svg:not([class*='size-'])]:size-4`;
  return (
    <fieldset
      className={`board-hud pointer-events-auto relative flex max-w-full items-center gap-1 rounded-xl border ${borderless ? "border-transparent" : "border-border"} bg-background p-1 shadow-tool`}
      data-testid="canvas-zoom-bar"
      aria-label={t("canvasControls")}
      aria-description={description}
    >
      <Hint label={t("zoomOutHint")} side="top">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={disabled || zoom <= 0.01}
          aria-label={t("zoomOut")}
          className={toolButton}
          onClick={onZoomOut}
        >
          <Minus aria-hidden="true" />
        </Button>
      </Hint>
      <Hint label={t("resetZoomHint")} side="top">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={`${toolMotion.button} h-11 min-w-16 text-base tabular-nums max-[639px]:h-8 max-[639px]:min-w-14 max-[639px]:text-sm max-[399px]:min-w-12 max-[399px]:px-1`}
          disabled={disabled}
          aria-label={t("resetZoom", { percent: zoomPercent })}
          onClick={onResetZoom}
        >
          {zoomPercent}
        </Button>
      </Hint>
      <Hint label={t("zoomInHint")} side="top">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={disabled || zoom >= 4}
          aria-label={t("zoomIn")}
          className={toolButton}
          onClick={onZoomIn}
        >
          <Plus aria-hidden="true" />
        </Button>
      </Hint>
      <span
        aria-hidden="true"
        className={`mx-0.5 h-6 w-px max-[639px]:h-5 max-[399px]:hidden ${borderless ? "" : "bg-border"}`}
      />
      <Hint label={t("fitToNotesHint")} side="top">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          disabled={disabled}
          aria-label={fitLabel ?? t("fitToNotes")}
          className={toolButton}
          onClick={onFitToNotes}
        >
          <Maximize2 aria-hidden="true" />
        </Button>
      </Hint>
      {onSearchOpen ? (
        <Hint label={searchText("open")} side="top">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={searchText("open")}
            className={toolButton}
            data-testid="note-search-open"
            onClick={onSearchOpen}
          >
            <Search aria-hidden="true" />
          </Button>
        </Hint>
      ) : null}
    </fieldset>
  );
}

// 道具の列のペンの絵。ペンか蛍光ペンかを絵で、色をペン先の下の短い帯で映す。
function PenToolIcon({
  kind,
  color,
}: {
  kind: BoardStrokeKind;
  color?: BoardStrokeColor;
}) {
  return (
    <>
      {kind === "highlighter" ? (
        <Highlighter aria-hidden="true" />
      ) : (
        <Pencil aria-hidden="true" style={{ scale: TOOL_ICON_SCALE.pen }} />
      )}
      {color ? (
        <span
          aria-hidden="true"
          data-pen-color={color}
          className="pointer-events-none absolute bottom-1 left-1/2 h-1 w-4 -translate-x-1/2 rounded-full max-[639px]:bottom-0.5 max-[639px]:w-3"
          style={{ background: `var(--ib-color-pen-${color})` }}
        />
      ) : null}
    </>
  );
}
