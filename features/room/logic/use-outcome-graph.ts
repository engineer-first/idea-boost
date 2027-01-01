"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  type GraphAction,
  type GraphAnchor,
  type GraphContextItem,
  GraphEditConflictSchema,
  type GraphPlaceKind,
  type GraphResponse,
  GraphResponseSchema,
} from "@/contracts/outcome-graph";
import { placeChild } from "./outcome-graph-layout";

/** 開いている間に、ほかの人が置いたカードや入った回答を読み直す間隔。 */
export const GRAPH_REFRESH_MS = 5000;

export type OutcomeGraphState = {
  graph: GraphResponse | null;
  loadFailed: boolean;
  placing: boolean;
  error: "place" | "move" | null;
  reload: () => void;
  /**
   * 選んだ親の先にカードを置く。続きのキャンバスで選んだ物は context に添え、
   * 線をその物から出すため anchors に鍵を添える。置けたら新しいカードの ID を返す。
   */
  place: (
    kind: GraphPlaceKind,
    parents: string[],
    instruction: string,
    context?: GraphContextItem[],
    anchors?: GraphAnchor[],
  ) => Promise<string | null>;
  move: (cardId: string, x: number, y: number) => void;
  /**
   * AI の回答を人が直す。AI の回答は消さずに残る。seenEditedAt は、直し始めたときに見ていた文の時刻。
   * その間にほかの人が直していたら保存せず、今の文を読み込んで conflict を返す。
   */
  edit: (
    cardId: string,
    body: string,
    seenEditedAt: number | null,
  ) => Promise<GraphEditOutcome>;
};
export type GraphEditOutcome = "saved" | "conflict" | "failed";

/**
 * 成果のグラフを読み、カードを置く・動かす。真実は RoomDO にあり、ここは読んだ結果を持つだけ。
 * 画面が見えている間は一定の間隔で読み直す（回答は各自の AI が別の経路で入れるため）。
 */
export function useOutcomeGraph(roomId: string | null): OutcomeGraphState {
  // 部屋が決まるまで（続きのルームでない・自由な盤面でない）は読まない。
  const endpoint =
    roomId === null
      ? null
      : `/api/completed-rooms/${encodeURIComponent(roomId)}/graph`;
  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<"place" | "move" | null>(null);
  const graphRef = useRef(graph);
  graphRef.current = graph;
  // 部屋が変わった後に、前の部屋の読み込みの結果を入れない。
  const endpointRef = useRef(endpoint);
  endpointRef.current = endpoint;
  // 書き込みの最中に読み直した古い結果で、書いた結果を上書きしない。
  const writes = useRef(0);
  // 続けて読み直したとき、先に頼んだ古い結果が後から届いても入れない。
  const loads = useRef({ started: 0, applied: 0 });

  const load = useCallback(async () => {
    if (endpoint === null) return;
    const startedWrites = writes.current;
    loads.current.started += 1;
    const order = loads.current.started;
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const parsed = GraphResponseSchema.parse(await response.json());
      if (
        writes.current !== startedWrites ||
        endpointRef.current !== endpoint ||
        order < loads.current.applied
      )
        return;
      loads.current.applied = order;
      setGraph(parsed);
      setLoadFailed(false);
    } catch {
      if (!graphRef.current) setLoadFailed(true);
    }
  }, [endpoint]);

  useEffect(() => {
    if (endpoint === null) {
      setGraph(null);
      return;
    }
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, GRAPH_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [endpoint, load]);

  const send = useCallback(
    async (
      action: GraphAction,
      // 断られたときの本文から、今のグラフを読む。
      readRefused?: (response: Response) => Promise<GraphResponse | null>,
    ): Promise<GraphResponse | null> => {
      if (endpoint === null) return null;
      writes.current += 1;
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(action),
        });
        const parsed = response.ok
          ? GraphResponseSchema.parse(await response.json())
          : ((await readRefused?.(response)) ?? null);
        if (parsed) {
          // 書き込みの間に始めた読み直しも、返事より古いことがある。
          writes.current += 1;
          setGraph(parsed);
        }
        return parsed;
      } catch {
        return null;
      }
    },
    [endpoint],
  );

  const place = useCallback(
    async (
      kind: GraphPlaceKind,
      parents: string[],
      instruction: string,
      context?: GraphContextItem[],
      anchors?: GraphAnchor[],
    ) => {
      const before = graphRef.current?.cards ?? [];
      setPlacing(true);
      setError(null);
      const result = await send({
        action: "create",
        kind,
        parents,
        instruction,
        ...placeChild(before, parents),
        ...(context && context.length > 0 ? { context } : {}),
        ...(anchors && anchors.length > 0 ? { anchors } : {}),
      });
      setPlacing(false);
      if (!result) {
        setError("place");
        return null;
      }
      const known = new Set(before.map((card) => card.id));
      // 置いた順に返る。同時にほかの人も置いていることがあるので、自分の最後の 1 枚を取る。
      return (
        result.cards.findLast((card) => card.mine && !known.has(card.id))?.id ??
        null
      );
    },
    [send],
  );

  const move = useCallback(
    (cardId: string, x: number, y: number) => {
      // 動かした位置をすぐ出し、保存できなければ知らせて読み直す。
      setGraph((current) =>
        current
          ? {
              ...current,
              cards: current.cards.map((card) =>
                card.id === cardId ? { ...card, x, y } : card,
              ),
            }
          : current,
      );
      setError(null);
      void send({
        action: "move",
        cardId,
        x: Math.round(x),
        y: Math.round(y),
      }).then((result) => {
        if (!result) {
          setError("move");
          void load();
        }
      });
    },
    [send, load],
  );

  const edit = useCallback(
    async (
      cardId: string,
      body: string,
      seenEditedAt: number | null,
    ): Promise<GraphEditOutcome> => {
      let conflicted = false;
      const saved = await send(
        { action: "edit", cardId, body, seenEditedAt },
        async (response) => {
          const conflict = GraphEditConflictSchema.safeParse(
            await response.json(),
          );
          conflicted = conflict.success;
          return conflict.success ? conflict.data.latest : null;
        },
      );
      if (conflicted) return "conflict";
      return saved ? "saved" : "failed";
    },
    [send],
  );

  return {
    graph,
    loadFailed,
    placing,
    error,
    reload: () => {
      setLoadFailed(false);
      void load();
    },
    place,
    move,
    edit,
  };
}
