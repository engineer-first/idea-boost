"use client";

import { Maximize2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type CSSProperties, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_IDEA_MAP_SETTINGS,
  type IdeaMapSettings,
} from "@/contracts/idea-map-settings";
import type { CanvasCamera } from "../logic/canvas-camera";
import { resolveIdeaMapAxisLabels } from "../logic/idea-map-axis";
import {
  ideaMapEdgeLabelAnchors,
  type ScreenArea,
} from "../logic/idea-map-edge-labels";
import { getIdeaMapWorldLayout } from "../logic/idea-value-feasibility-map";
import { type LiveCamera, useLiveCamera } from "../logic/live-camera";

export type IdeaMapEdgeLabelsProps = {
  live: LiveCamera | undefined;
  camera: CanvasCamera;
  sizeLevel: number;
  settings?: IdeaMapSettings;
  // 盤面のうち、上の帯や下の欄に隠れずに見えている範囲（盤面の左上を原点にした px）。
  getArea: () => ScreenArea | null;
  onFitAll?: () => void;
};

const PILL =
  "pointer-events-none absolute rounded-full border border-border bg-background px-2.5 py-1 font-semibold text-foreground text-xs leading-none shadow-tool";

/**
 * スマホ縦で 2 軸マップに寄っている間、見えているマップ面の上下左右の端に軸の名前を出す（案 B）。
 * マップ面が全部見えている間は、マップの軸がそのまま読めるので何も出さない。
 * 寄っている間だけ、右下に「全体を表示」を出す。
 */
export function IdeaMapEdgeLabels({
  live,
  camera,
  sizeLevel,
  settings = DEFAULT_IDEA_MAP_SETTINGS,
  getArea,
  onFitAll,
}: IdeaMapEdgeLabelsProps) {
  const t = useTranslations("app.boardMap");
  const canvas = useTranslations("app.boardCanvas");
  const locale = useLocale() === "en" ? "en" : "ja";
  const current = useLiveCamera(live, camera);
  // 上の帯や下の欄の大きさは、カメラが止まるたびに測り直す（動かしている途中は測らない）。
  const [measured, setMeasured] = useState<{
    camera: CanvasCamera;
    area: ScreenArea | null;
  } | null>(null);
  if (measured?.camera !== camera) setMeasured({ camera, area: getArea() });
  const area = measured?.area ?? null;
  if (area === null) return null;
  const { plane } = getIdeaMapWorldLayout(sizeLevel);
  const anchors = ideaMapEdgeLabelAnchors(
    {
      x: plane.x * current.zoom + current.x,
      y: plane.y * current.zoom + current.y,
      width: plane.width * current.zoom,
      height: plane.height * current.zoom,
    },
    area,
  );
  if (anchors === null) return null;
  const axes = resolveIdeaMapAxisLabels(settings, locale);
  const labels = axes.custom
    ? {
        top: t("edgeHigh", { axis: axes.y }),
        bottom: t("edgeLow", { axis: axes.y }),
        left: t("edgeLow", { axis: axes.x }),
        right: t("edgeHigh", { axis: axes.x }),
      }
    : {
        top: t("edgeHigh", { axis: axes.y }),
        bottom: t("edgeLow", { axis: axes.y }),
        left: t("feasibilityLow"),
        right: t("feasibilityHighEdge"),
      };
  const vertical = { writingMode: "vertical-rl" } satisfies CSSProperties;
  return (
    <div
      className="pointer-events-none absolute inset-0 z-20"
      data-testid="idea-map-edge-labels"
    >
      <span
        aria-hidden="true"
        className={`${PILL} -translate-x-1/2`}
        data-testid="idea-map-edge-label-top"
        style={{ left: anchors.top.x, top: anchors.top.y }}
      >
        {labels.top}
      </span>
      <span
        aria-hidden="true"
        className={`${PILL} -translate-x-1/2 -translate-y-full`}
        data-testid="idea-map-edge-label-bottom"
        style={{ left: anchors.bottom.x, top: anchors.bottom.y }}
      >
        {labels.bottom}
      </span>
      <span
        aria-hidden="true"
        className={`${PILL} -translate-y-1/2 px-1 py-2.5`}
        data-testid="idea-map-edge-label-left"
        style={{ left: anchors.left.x, top: anchors.left.y, ...vertical }}
      >
        {labels.left}
      </span>
      <span
        aria-hidden="true"
        className={`${PILL} -translate-x-full -translate-y-1/2 px-1 py-2.5`}
        data-testid="idea-map-edge-label-right"
        style={{ left: anchors.right.x, top: anchors.right.y, ...vertical }}
      >
        {labels.right}
      </span>
      {onFitAll ? (
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={canvas("fitToNotesHint")}
          className="pointer-events-auto absolute rounded-full shadow-tool"
          data-testid="idea-map-fit-all"
          style={{
            right: `calc(100% - ${area.right - 12}px)`,
            bottom: `calc(100% - ${area.bottom - 12}px)`,
          }}
          onClick={onFitAll}
        >
          <Maximize2 aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}
