"use client";

import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import {
  GRAPH_ROOT_ID,
  type GraphCard,
  type GraphPlaceKind,
} from "@/contracts/outcome-graph";
import { canContinueFrom } from "../logic/outcome-graph-layout";
import { useGraphSelection } from "../logic/use-graph-selection";
import { useOutcomeGraph } from "../logic/use-outcome-graph";
import type { ConnectPrdDoc } from "../logic/use-prd-doc";
import { usePhoneBoard, useWideBoard } from "../logic/use-wide-board";
import type { GraphComposerMode } from "../molecules/graph-composer";
import { claudeStartUrl } from "../molecules/prd-connector-guide";
import { OUTCOME_STEP_PARAM } from "../molecules/room-outcome-view";
import { OutcomeGraphView } from "../organisms/outcome-graph-view";
import { OutcomePrd } from "./outcome-prd";

/**
 * 選んだカードで次にできること。1 枚だけ選んだのが回答待ちの指示なら実行の入口や待つことを、
 * そうでなく先に続けられるなら書く欄を出す。/graph と続きのキャンバスで同じにする。
 */
export function useGraphComposerMode({
  roomId,
  selected,
  byId,
  signedIn,
  onSignIn,
}: {
  roomId: string;
  selected: readonly string[];
  byId: ReadonlyMap<string, GraphCard>;
  signedIn: boolean;
  onSignIn?: () => Promise<void>;
}): GraphComposerMode {
  const t = useTranslations("app.outcomeGraph");
  const only = selected.length === 1 ? byId.get(selected[0] ?? "") : undefined;
  if (only?.kind === "prompt" && only.answer === null) {
    if (!only.mine) return { kind: "waitingOthers" };
    if (signedIn)
      return {
        kind: "run",
        url: claudeStartUrl(t("runPrompt", { roomId, cardId: only.id })),
      };
    return onSignIn ? { kind: "signIn", onSignIn } : { kind: "blocked" };
  }
  return selected.length > 0 &&
    selected.every((id) => canContinueFrom(id, byId))
    ? { kind: "compose" }
    : { kind: "blocked" };
}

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
  const [merging, setMerging] = useState(false);
  const cards = state.graph?.cards ?? [];
  const { selected, setSelected, onSelect, byId, numberOf, path, only } =
    useGraphSelection(cards, [GRAPH_ROOT_ID]);
  const labelOf = useCallback(
    (id: string) =>
      id === GRAPH_ROOT_ID
        ? t("root")
        : t("number", { n: numberOf.get(id) ?? 0 }),
    [numberOf, t],
  );
  const mode = useGraphComposerMode({
    roomId,
    selected,
    byId,
    signedIn,
    onSignIn,
  });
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
