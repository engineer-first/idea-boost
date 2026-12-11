"use client";
import {
  type LucideIcon,
  PanelsTopLeft,
  ScrollText,
  Sparkles,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CanvasBounds } from "../logic/canvas-camera";

/** 空いた区画で、最初にすること。 */
export type BoardStartArea = "mockup" | "ai" | "prd";

const ICONS: Record<BoardStartArea, LucideIcon> = {
  mockup: PanelsTopLeft,
  ai: Sparkles,
  prd: ScrollText,
};

export type BoardAreaStartProps = {
  area: BoardStartArea;
  /** 区画の範囲（板の座標）。 */
  bounds: CanvasBounds;
  disabled?: boolean;
  onStart: () => void;
};

/**
 * 地図で空いた区画へ移ったとき、その区画（板の座標）に点線の枠と、最初にすることのボタンだけを出す。
 * 説明文は出さない。
 */
export function BoardAreaStart({
  area,
  bounds,
  disabled = false,
  onStart,
}: BoardAreaStartProps) {
  const t = useTranslations("app.boardMinimap.start");
  const Icon = ICONS[area];
  return (
    <div
      data-testid="board-area-start"
      data-area={area}
      className="pointer-events-none absolute flex items-center justify-center rounded-xl border-2 border-dashed border-line-strong"
      style={{
        left: bounds.x,
        top: bounds.y,
        width: bounds.width,
        height: bounds.height,
      }}
    >
      <Button
        type="button"
        size="lg"
        disabled={disabled}
        className={cn(
          "pointer-events-auto h-14 gap-2 px-6 text-lg",
          // DESIGN.md の AI の操作（`ai`・`button-ai`）。
          area === "ai" &&
            "bg-linear-to-r from-ai to-primary text-primary-foreground hover:brightness-90 disabled:bg-none",
        )}
        // 板のパン・範囲選択・頼む欄を閉じる操作へ押下を渡さない。
        data-graph-keep=""
        data-board-ask=""
        onPointerDown={(event) => event.stopPropagation()}
        onClick={onStart}
      >
        <Icon aria-hidden="true" className="size-6" />
        {t(area)}
      </Button>
    </div>
  );
}
