"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import {
  GRAPH_PARENTS_MAX,
  GRAPH_ROOT_ID,
  type GraphPlaceKind,
} from "@/contracts/outcome-graph";
import { canContinueFrom, pathOf } from "../logic/outcome-graph-layout";
import { useOutcomeGraph } from "../logic/use-outcome-graph";
import type { ConnectPrdDoc } from "../logic/use-prd-doc";
import { usePhoneBoard, useWideBoard } from "../logic/use-wide-board";
import type { GraphComposerMode } from "../molecules/graph-composer";
import { claudeStartUrl } from "../molecules/prd-connector-guide";
import { OUTCOME_STEP_PARAM } from "../molecules/room-outcome-view";
import { OutcomeGraphView } from "../organisms/outcome-graph-view";
import { OutcomePrd } from "./outcome-prd";

export type OutcomeGraphProps = {
  roomId: string;
  /** Google でログインしているか。自分の Claude で実行できるのはログインした人だけ。 */
  signedIn: boolean;
  /** ゲストが Google でログインする。ログイン後はこの画面へ戻る。 */
  onSignIn?: () => Promise<void>;
  /** 右の PRD の、同時に書く文書の接続。テストと stories で差し替える。 */
  connectPrd?: ConnectPrdDoc;
};

/**
 * 成果から PRD を組み立てるキャンバス。カードを選び、その先に指示や文脈を置き、
 * 自分のカードは自分の Claude で実行する。右に、みんなで直す PRD を置く。
 */
export function OutcomeGraph({
  roomId,
  signedIn,
  onSignIn,
  connectPrd,
}: OutcomeGraphProps) {
  const t = useTranslations("app.outcomeGraph");
  const state = useOutcomeGraph(roomId);
  const phone = usePhoneBoard();
  const wide = useWideBoard();
  const [selected, setSelected] = useState<string[]>([GRAPH_ROOT_ID]);
  const [merging, setMerging] = useState(false);
  const cards = state.graph?.cards ?? [];
  const byId = useMemo(
    () => new Map(cards.map((card) => [card.id, card])),
    [cards],
  );
  const numberOf = useMemo(
    () => new Map(cards.map((card, index) => [card.id, index + 1])),
    [cards],
  );
  const labelOf = useCallback(
    (id: string) =>
      id === GRAPH_ROOT_ID
        ? t("root")
        : t("number", { n: numberOf.get(id) ?? 0 }),
    [numberOf, t],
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
  const mode: GraphComposerMode =
    only?.kind === "prompt" && only.answer === null
      ? !only.mine
        ? { kind: "waitingOthers" }
        : signedIn
          ? {
              kind: "run",
              url: claudeStartUrl(t("runPrompt", { roomId, cardId: only.id })),
            }
          : onSignIn
            ? { kind: "signIn", onSignIn }
            : { kind: "blocked" }
      : selected.every((id) => canContinueFrom(id, byId))
        ? { kind: "compose" }
        : { kind: "blocked" };
  async function onPlace(kind: GraphPlaceKind, instruction: string) {
    const id = await state.place(kind, selected, instruction);
    if (!id) return false;
    setSelected([id]);
    setMerging(false);
    return true;
  }
  return (
    <OutcomeGraphView
      graph={state.graph}
      loadFailed={state.loadFailed}
      onRetry={state.reload}
      selected={selected}
      path={path}
      labelOf={labelOf}
      onSelect={onSelect}
      onMove={state.move}
      merging={merging}
      onToggleMerge={() => setMerging((current) => !current)}
      composer={{
        from:
          mode.kind === "compose"
            ? t("from", { cards: selected.map(labelOf).join("・") })
            : selected.map(labelOf).join("・"),
        mode,
        onPlace,
        placing: state.placing,
        error:
          state.error === "place"
            ? t("placeError")
            : state.error === "move"
              ? t("moveError")
              : null,
      }}
      readable={
        only?.answer ? { card: only, number: numberOf.get(only.id) ?? 0 } : null
      }
      prd={<OutcomePrd roomId={roomId} connect={connectPrd} />}
      backHref={`/completed-rooms/${encodeURIComponent(roomId)}?${OUTCOME_STEP_PARAM}=canvas`}
      phone={phone}
      wide={wide}
    />
  );
}
