"use client";

import {
  GitMerge,
  Hourglass,
  MessageSquareText,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { GraphCard } from "@/contracts/outcome-graph";
import type { PrdSource } from "@/contracts/outcome-prd";

/** キャンバスと一覧で同じに見せるカードの面。選んだときだけ選択の輪を出す。影はキャンバスの上でだけ付ける。 */
export const graphCardSurfaceClass =
  "w-[280px] rounded-lg bg-card p-3 text-left text-card-foreground";
export const graphCardSelectedClass =
  "ring-2 ring-state-select ring-offset-2 ring-offset-canvas";

/** 根（決めた課題・問い・アイデア）。どのカードの経路にも入る。 */
export function GraphRootBody({ source }: { source: PrdSource }) {
  const t = useTranslations("app.outcomeGraph");
  return (
    <span className="block space-y-1.5">
      <span className="block text-sm font-bold">{t("root")}</span>
      {(["issue", "question", "idea"] as const)
        // 決めていない課題・問い（フリーボードから決めた部屋）は、空の行で出さない。
        .filter((key) => key === "idea" || source[key].trim() !== "")
        .map((key) => (
          <span key={key} className="block text-sm leading-6">
            <span className="text-xs text-muted-foreground">{t(key)}</span>
            <span className="line-clamp-2 block">{source[key] || "—"}</span>
          </span>
        ))}
    </span>
  );
}

/** カードの種類の札。 */
function chipLabel(
  t: ReturnType<typeof useTranslations<"app.outcomeGraph">>,
  kind: GraphCard["kind"],
): string {
  if (kind === "mockup") return t("chip.mockup");
  return kind === "prompt" ? t("chip.prompt") : t("chip.note");
}
/** 指示と回答、または人が足した文脈。回答待ちは砂時計で示す。 */
export function GraphCardBody({
  card,
  number,
  imageSrc,
}: {
  card: GraphCard;
  number: number;
  /** 成果に足した画面の絵。読み上げ名はカードのボタンが持つので、絵は飾りとして出す。 */
  imageSrc?: string;
}) {
  const t = useTranslations("app.outcomeGraph");
  const KindIcon =
    card.kind === "prompt"
      ? Sparkles
      : card.kind === "mockup"
        ? Smartphone
        : MessageSquareText;
  return (
    <span className="block space-y-2">
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <KindIcon aria-hidden="true" className="size-3.5" />
        <span>{chipLabel(t, card.kind)}</span>
        <span>{t("number", { n: number })}</span>
        {card.parents.length > 1 ? (
          <span className="inline-flex items-center gap-1">
            <GitMerge aria-hidden="true" className="size-3.5" />
            {t("merged", { count: card.parents.length })}
          </span>
        ) : null}
        {card.mine ? <span className="ml-auto">{t("mine")}</span> : null}
      </span>
      {/* 絵を出すカードも、並べ方が見込むカードの高さ（GRAPH_CARD_HEIGHT）に収まるよう、文を詰める。 */}
      <span
        className={`${imageSrc ? "line-clamp-1" : "line-clamp-3"} block text-sm font-semibold leading-6`}
      >
        {card.instruction}
      </span>
      {imageSrc ? (
        // biome-ignore lint/performance/noImgElement: 元の成果の API が返す画面の絵。next/image の最適化を通さない（ログインの Cookie で読む）。
        <img
          src={imageSrc}
          alt=""
          loading="lazy"
          draggable={false}
          className="block h-12 w-full rounded-md border border-border bg-muted object-cover object-top"
        />
      ) : null}
      {card.kind === "prompt" ? (
        card.answer ? (
          <span className="block rounded-lg bg-secondary px-2.5 py-2">
            <span className="sr-only">{t("answer")}</span>
            <span className="line-clamp-4 block whitespace-pre-line text-sm leading-6">
              {card.answer.edited ?? card.answer.body}
            </span>
          </span>
        ) : (
          <span className="flex items-center gap-1.5 rounded-lg bg-secondary px-2.5 py-2 text-xs text-muted-foreground">
            <Hourglass aria-hidden="true" className="size-3.5" />
            {t("waiting")}
          </span>
        )
      ) : null}
      {card.mockup?.liked ? (
        <span
          className={`${imageSrc ? "line-clamp-1" : "line-clamp-3"} block rounded-lg bg-secondary px-2.5 py-2 text-sm leading-6`}
        >
          {t("liked", { liked: card.mockup.liked })}
        </span>
      ) : null}
    </span>
  );
}

/**
 * カードを選ぶボタンの読み上げ名。回答の全文は読み上げず、種類・番号・合流・自分のか・指示の頭・回答待ちかを伝える。
 * 見えている札（合流・「あなた」）は GraphCardBody と同じ順で入れる（声で操作する人が見えている文字で呼べるように）。
 */
export function useGraphCardLabel(): (
  card: GraphCard,
  number: number,
) => string {
  const t = useTranslations("app.outcomeGraph");
  return (card, number) =>
    [
      chipLabel(t, card.kind),
      t("number", { n: number }),
      card.parents.length > 1
        ? t("merged", { count: card.parents.length })
        : null,
      card.mine ? t("mine") : null,
      card.instruction.length > 80
        ? `${card.instruction.slice(0, 80)}…`
        : card.instruction,
      card.kind === "prompt" && card.answer === null ? t("waiting") : null,
    ]
      .filter(Boolean)
      .join(" ");
}
