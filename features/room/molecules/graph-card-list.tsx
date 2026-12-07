"use client";

import { CornerDownRight, Route } from "lucide-react";
import { useTranslations } from "next-intl";
import { GRAPH_ROOT_ID, type GraphResponse } from "@/contracts/outcome-graph";
import { cn } from "@/lib/utils";
import {
  GraphCardBody,
  GraphRootBody,
  graphCardSelectedClass,
  graphCardSurfaceClass,
  useGraphCardLabel,
} from "./graph-card-body";

/**
 * スマホ縦で、キャンバスの代わりにカードを置いた順に並べる。どのカードから続くかを番号で示し、
 * 押して選ぶ操作はキャンバスと同じにする。
 */
export function GraphCardList({
  graph,
  selected,
  path,
  labelOf,
  onSelect,
}: {
  graph: GraphResponse;
  selected: readonly string[];
  path: ReadonlySet<string>;
  labelOf: (id: string) => string;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("app.outcomeGraph");
  const labelOfCard = useGraphCardLabel();
  // 選んだカードは選択の輪、AI に渡る経路のカードは細い輪と「AI に渡る」の印で示す（色だけにしない）。
  const onPath = (id: string) => !selected.includes(id) && path.has(id);
  const itemClass = (id: string) =>
    cn(
      graphCardSurfaceClass,
      "w-full border border-border",
      selected.includes(id) && graphCardSelectedClass,
      onPath(id) && "border-state-select",
    );
  const pathMark = (id: string) =>
    onPath(id) ? (
      <span className="ml-auto inline-flex items-center gap-1 text-muted-foreground">
        <Route aria-hidden="true" className="size-3.5 text-state-select" />
        {t("onPath")}
      </span>
    ) : null;
  return (
    <ol aria-label={t("cards")} className="space-y-3">
      <li className="space-y-1">
        {onPath(GRAPH_ROOT_ID) ? (
          <p className="flex px-1 text-xs">{pathMark(GRAPH_ROOT_ID)}</p>
        ) : null}
        <button
          type="button"
          aria-label={t("root")}
          aria-pressed={selected.includes(GRAPH_ROOT_ID)}
          onClick={() => onSelect(GRAPH_ROOT_ID)}
          className={itemClass(GRAPH_ROOT_ID)}
        >
          <GraphRootBody source={graph.source} />
        </button>
      </li>
      {graph.cards.map((card, index) => (
        <li key={card.id} className="space-y-1">
          <p className="flex items-center gap-1 px-1 text-xs text-muted-foreground">
            <CornerDownRight aria-hidden="true" className="size-3.5" />
            {t("after", {
              cards: card.parents.map((parent) => labelOf(parent)).join("・"),
            })}
            {pathMark(card.id)}
          </p>
          <button
            type="button"
            aria-label={labelOfCard(card, index + 1)}
            aria-pressed={selected.includes(card.id)}
            onClick={() => onSelect(card.id)}
            className={itemClass(card.id)}
          >
            <GraphCardBody card={card} number={index + 1} />
          </button>
        </li>
      ))}
    </ol>
  );
}
