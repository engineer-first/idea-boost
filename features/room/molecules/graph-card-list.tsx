"use client";

import { CornerDownRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { GRAPH_ROOT_ID, type GraphResponse } from "@/contracts/outcome-graph";
import { cn } from "@/lib/utils";
import {
  GraphCardBody,
  GraphRootBody,
  graphCardSelectedClass,
  graphCardSurfaceClass,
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
  const itemClass = (id: string) =>
    cn(
      graphCardSurfaceClass,
      "w-full",
      selected.includes(id) && graphCardSelectedClass,
      !selected.includes(id) && path.has(id) && "ring-1 ring-state-select/60",
    );
  return (
    <ol aria-label={t("cards")} className="space-y-3">
      <li>
        <button
          type="button"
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
          </p>
          <button
            type="button"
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
