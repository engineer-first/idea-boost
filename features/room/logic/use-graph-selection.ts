"use client";

import { useCallback, useMemo, useState } from "react";
import { GRAPH_PARENTS_MAX, type GraphCard } from "@/contracts/outcome-graph";
import { pathOf } from "./outcome-graph-layout";

/**
 * 成果のグラフで選んだカード。足して選べるのは合流できる数まで。
 * /graph と続きのキャンバスで同じ選び方にする。
 */
export function useGraphSelection(
  cards: readonly GraphCard[],
  initial: readonly string[],
) {
  const [selected, setSelected] = useState<string[]>(() => [...initial]);
  const byId = useMemo(
    () => new Map(cards.map((card) => [card.id, card])),
    [cards],
  );
  const numberOf = useMemo(
    () => new Map(cards.map((card, index) => [card.id, index + 1])),
    [cards],
  );
  const onSelect = useCallback((id: string, add: boolean) => {
    setSelected((current) => {
      if (!add) return [id];
      if (current.includes(id))
        return current.length > 1
          ? current.filter((item) => item !== id)
          : current;
      return current.length >= GRAPH_PARENTS_MAX ? current : [...current, id];
    });
  }, []);
  const path = useMemo(() => pathOf(cards, selected), [cards, selected]);
  const only = selected.length === 1 ? byId.get(selected[0] ?? "") : undefined;
  return { selected, setSelected, onSelect, byId, numberOf, path, only };
}
