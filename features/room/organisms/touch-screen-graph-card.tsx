"use client";

import { Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import type { GraphCard } from "@/contracts/outcome-graph";
import { cn } from "@/lib/utils";
import { useLazyModule } from "../logic/lazy-module";
import type { TouchScreenControls } from "../logic/use-touch-screens";
import {
  graphCardSelectedClass,
  graphCardSurfaceClass,
} from "../molecules/graph-card-body";
import type { TouchScreenCardProps } from "../molecules/touch-screen-card";
import { touchScreenCard } from "./touch-screen-card-lazy";

export type TouchCardExtras = Pick<
  TouchScreenCardProps,
  "ai" | "onAddToPrd" | "onUsed"
>;

/** 部品が届かないと見なすまで。その後も読み直し続け、それまでは文章の返事を出す。 */
const STALLED_MS = 5_000;

/**
 * 触れる画面案のあるカード。見出しの行を押すと選び、引きずると動かす。下の画面は押して試せる。
 * 部品を読み終えるまでと読めないときは、AI の文章の返事を出す。
 */
export function TouchScreenGraphCard({
  card,
  number,
  selected,
  disabled,
  controls,
  extras,
  pickKey,
  pickProps,
}: {
  card: GraphCard;
  number: number;
  selected: boolean;
  disabled: boolean;
  controls: TouchScreenControls;
  /** 自分の AI に頼む口、企画書に入れる口、使われたことの知らせ。 */
  extras?: TouchCardExtras;
  /** 範囲選択と、選んだ枠の大きさの測り直しに使う鍵（data-board-pick）。 */
  pickKey: string;
  /** 見出しの行に付ける、選ぶ・引きずる操作。 */
  pickProps: ComponentProps<"button">;
}) {
  const t = useTranslations("app.touchScreen");
  const graph = useTranslations("app.outcomeGraph");
  const { value } = useLazyModule(touchScreenCard, STALLED_MS);
  const Screen = value?.TouchScreenCard;
  return (
    <div
      data-board-pick={pickKey}
      // 中で書いている間も、ピンチ・Ctrl+ホイールは盤面を拡大する（use-canvas-camera）。
      data-board-zoom-through=""
      className={cn(
        graphCardSurfaceClass,
        "p-0 shadow-tool",
        selected && graphCardSelectedClass,
      )}
    >
      <button
        type="button"
        className="block w-full cursor-pointer touch-none rounded-lg p-3 pb-2 text-left"
        {...pickProps}
        aria-label={[
          t("title"),
          graph("number", { n: number }),
          card.mine ? graph("mine") : null,
          card.instruction,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <Smartphone aria-hidden="true" className="size-3.5" />
          <span>{t("title")}</span>
          <span>{graph("number", { n: number })}</span>
          {card.mine ? <span className="ml-auto">{graph("mine")}</span> : null}
        </span>
        <span className="mt-1 line-clamp-1 block text-sm leading-6 font-semibold">
          {card.instruction}
        </span>
      </button>
      {/* 中で押す・書く間に、盤面のパン（手のひらツールも）や付箋の選びへ渡さない。 */}
      <div
        data-board-native-control=""
        data-board-wheel-through=""
        className="px-3 pb-3"
        onPointerDown={(event) => event.stopPropagation()}
      >
        {Screen ? (
          <Screen controls={controls} disabled={disabled} {...extras} />
        ) : (
          <p className="line-clamp-6 rounded-lg bg-secondary px-2.5 py-2 text-sm leading-6 whitespace-pre-line">
            {card.answer?.edited ?? card.answer?.body}
          </p>
        )}
      </div>
    </div>
  );
}
