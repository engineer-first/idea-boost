"use client";

import { useCallback, useState } from "react";
import type { BoardImageSource } from "../logic/board-image-input";
import { boardImageSourcesFromFiles } from "../logic/board-image-input";
import { BOARD_AREA_PADDING } from "../logic/board-minimap";
import type { CanvasBounds } from "../logic/canvas-camera";
import { outcomeImageArea } from "../logic/outcome-rim";
import { useBoardImageInput } from "../logic/use-board-image-input";
import type { useBoardImageTexts } from "../logic/use-board-image-texts";
import type { BoardImageVia, useBoardImages } from "../logic/use-board-images";
import { BoardImageActions } from "../molecules/board-image-actions";
import {
  BOARD_IMAGE_LABEL_SPACE,
  BoardImageLayer,
} from "../molecules/board-image-layer";
import { BoardImageTool } from "../molecules/board-image-tool";
import { BoardImageViewer } from "../molecules/board-image-viewer";

/**
 * フリーボードの画面のカード（ADR 0046）。貼った・落とした・選んだ画面を見えている所の空きに置き、
 * 並べる・選んで操作する・開いて見るまでの部品を返す。
 */
export function useBoardImageCards({
  roomId,
  boardImages,
  contents: { texts, htmlWidths },
  enabled,
  isPhoneBoard,
  getPlacementArea,
  getObstacles,
  outcomeRim,
  pathTagRects,
  mockupRects,
  onRevealBounds,
  getZoom,
  onPick,
  keepSelectionOnModifier,
  investmentTotals,
}: {
  roomId: string;
  boardImages: ReturnType<typeof useBoardImages>;
  /** コードの画面の中身と、HTML の画面の幅。 */
  contents: ReturnType<typeof useBoardImageTexts>;
  /** 画面を足す・動かす・消せるか。 */
  enabled: boolean;
  isPhoneBoard: boolean;
  /** いま見えていて、物を置ける所。 */
  getPlacementArea: () => CanvasBounds | null;
  /** 置く・並べるときに避ける物。 */
  getObstacles: () => readonly CanvasBounds[];
  outcomeRim: CanvasBounds | null;
  pathTagRects: readonly CanvasBounds[];
  mockupRects: readonly CanvasBounds[];
  onRevealBounds: ((bounds: CanvasBounds, padding: number) => void) | undefined;
  getZoom: () => number;
  /** 画面を選んだ。続きのキャンバスで、ほかの札の選びとそろえる。 */
  onPick: (additive: boolean) => void;
  keepSelectionOnModifier: boolean;
  /** 画面ごとの投資の合計。 */
  investmentTotals: React.ComponentProps<
    typeof BoardImageLayer
  >["investmentTotals"];
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = boardImages.images.find((image) => image.id === openId) ?? null;
  // 見ていた画面がほかの人に消されたら、見るのをやめる（後で戻されても勝手に開き直さない）。
  if (openId !== null && open === null) setOpenId(null);
  const srcOf = (imageId: string) => `/api/rooms/${roomId}/images/${imageId}`;
  const { add, reject } = boardImages;
  const place = useCallback(
    (sources: BoardImageSource[], via: BoardImageVia) => {
      const area = getPlacementArea();
      if (!area) return;
      const obstacles = getObstacles();
      void add(
        sources,
        (sizes) => {
          // 成果で見えている所がいっぱいなら、成果のとなりに置き、貼った本人の画面だけをそこへ寄せる。
          const spot = outcomeImageArea(
            sizes,
            area,
            outcomeRim ? [outcomeRim, ...pathTagRects] : [],
            mockupRects,
            obstacles,
            isPhoneBoard,
          );
          if (spot !== area) onRevealBounds?.(spot, BOARD_AREA_PADDING);
          return spot;
        },
        obstacles,
        via,
      );
    },
    [
      add,
      getPlacementArea,
      getObstacles,
      isPhoneBoard,
      mockupRects,
      onRevealBounds,
      outcomeRim,
      pathTagRects,
    ],
  );
  useBoardImageInput({
    enabled,
    onSources: place,
    onRejected: (via) => reject(via, "format"),
    onFigma: () => reject("paste", "figma"),
  });
  // 引きずっている間は、選んだ画面の操作の列を隠す（付箋と同じ）。
  const [dragging, setDragging] = useState(false);
  const selected = boardImages.images.filter((image) =>
    boardImages.selectedIds.has(image.id),
  );

  return {
    layer: (
      <BoardImageLayer
        images={boardImages.images}
        srcOf={srcOf}
        codeTexts={texts}
        htmlWidths={htmlWidths}
        selectedIds={boardImages.selectedIds}
        disabled={!enabled}
        getZoom={getZoom}
        onSelect={(imageId, additive) => {
          boardImages.select(imageId, additive);
          onPick(additive);
        }}
        keepSelectionOnModifier={keepSelectionOnModifier}
        onMove={boardImages.move}
        onDelete={boardImages.removeSelected}
        onOpen={setOpenId}
        onClearSelection={boardImages.clearSelection}
        onDraggingChange={setDragging}
        investmentTotals={investmentTotals}
      />
    ),
    /** 選んだ画面の枠と操作の列。選んでいない・引きずっている間は null。 */
    actions:
      selected.length > 0 && !dragging
        ? {
            // 「画面 n」の札も含めた枠にし、操作の列が札を隠さないようにする。
            boxes: selected.map((image) => ({
              x: image.x,
              y: image.y - BOARD_IMAGE_LABEL_SPACE,
              width: image.width,
              height: image.height + BOARD_IMAGE_LABEL_SPACE,
            })),
            node: (
              <BoardImageActions
                count={selected.length}
                canArrange={boardImages.canArrange}
                disabled={!enabled}
                onArrange={() => boardImages.arrange(getObstacles())}
                onOpen={() => {
                  const only = selected[0];
                  if (only) setOpenId(only.id);
                }}
                onDelete={() => boardImages.removeSelected()}
              />
            ),
          }
        : null,
    tool: (buttonClassName: string, side: "top" | "right") => (
      <BoardImageTool
        buttonClassName={buttonClassName}
        side={side}
        pending={boardImages.pending}
        notice={boardImages.notice}
        disabled={!enabled}
        onFiles={(files) => {
          void boardImageSourcesFromFiles(files).then(
            ({ sources, rejected }) => {
              if (sources.length > 0) place(sources, "pick");
              if (rejected) reject("pick", "format");
            },
          );
        }}
        onDismissNotice={boardImages.dismissNotice}
      />
    ),
    /** 開いた画面を全面に見せる窓。 */
    viewer: (
      <BoardImageViewer
        image={open}
        src={open ? srcOf(open.id) : null}
        codeText={open ? texts[open.id] : undefined}
        htmlWidth={open ? htmlWidths[open.id] : undefined}
        onClose={() => setOpenId(null)}
      />
    ),
  };
}
