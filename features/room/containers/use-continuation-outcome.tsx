"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";
import type {
  OutcomeItemKey,
  OutcomeItemPosition,
  RoomContinuation,
} from "@/contracts/canvas-continuation";
import {
  type CompletedRoom,
  CompletedRoomSchema,
} from "@/contracts/completed-rooms";
import {
  FollowThroughResponseSchema,
  type NextStep,
} from "@/contracts/outcome-follow-through";
import {
  type OutcomeItemRect,
  outcomeItemRects,
} from "../logic/continuation-outcome-layout";
import type { RoomOutcome } from "../logic/outcome-text";
import { useOutcomeMapAlternatives } from "../logic/use-outcome-map-alternatives";
import { ContinuationOutcomeLayer } from "../organisms/continuation-outcome-layer";

export type ContinuationOutcomeOptions = {
  /** 元の成果のルーム。中身はこのルームの成果の REST で読む。出さないときは null。 */
  originRoomId: string | null;
  continuation: RoomContinuation | null;
  /** 続きのルームで動かした札の位置。 */
  positions: readonly OutcomeItemPosition[];
  /** まだ動かしていない札が避ける、先に置かれた物（PRD の札・画面・AI のカード）。 */
  obstacles?: readonly OutcomeItemRect[];
  disabled?: boolean;
  getZoom: () => number;
  /** 盤面での位置を続きのルームへ送る。 */
  onMove: (item: OutcomeItemKey, x: number, y: number) => void;
};

export type ContinuationOutcome = {
  /** 板の座標に置く層。 */
  layer: ReactNode;
  /** 置いた札の枠。画面や PRD の札を置くときに避け、地図と全体表示に入れる。 */
  rects: OutcomeItemRect[];
};

const NO_STEPS: readonly NextStep[] = [];
const NO_OBSTACLES: readonly OutcomeItemRect[] = [];
// 続きのルームでないときも毎回同じ配列を返し、使う側の memo と effect を動かさない。
const NO_RECTS: OutcomeItemRect[] = [];

function outcomeOf(room: CompletedRoom): RoomOutcome {
  const content = (phase: 1 | 2 | 3) =>
    room.decisions.find((decision) => decision.phase === phase)?.content ??
    null;
  return {
    issue: content(1),
    hmw: content(2),
    idea: content(3) ?? "",
    ...(room.solo ? { solo: true as const } : {}),
  };
}

/**
 * 続きのキャンバスに、元の成果のまとめマップと次に試すことの札を出す。
 * 中身は元の成果の REST で読み（見られる人の確かめはそちら）、盤面の位置だけを続きのルームが持つ。
 * 読めなかった札は出さない。
 */
export function useContinuationOutcome({
  originRoomId,
  continuation,
  positions,
  obstacles = NO_OBSTACLES,
  disabled = false,
  getZoom,
  onMove,
}: ContinuationOutcomeOptions): ContinuationOutcome {
  const [room, setRoom] = useState<{
    id: string;
    data: CompletedRoom;
  } | null>(null);
  const [steps, setSteps] = useState<{
    id: string;
    steps: readonly NextStep[];
  } | null>(null);

  useEffect(() => {
    if (!originRoomId) return;
    const request = new AbortController();
    const base = `/api/completed-rooms/${encodeURIComponent(originRoomId)}`;
    void (async () => {
      try {
        const response = await fetch(base, {
          cache: "no-store",
          signal: request.signal,
        });
        if (!response.ok) return;
        const data = CompletedRoomSchema.parse(await response.json());
        if (!request.signal.aborted) setRoom({ id: originRoomId, data });
      } catch {
        // 読めなければ札を出さない。
      }
    })();
    void (async () => {
      try {
        const response = await fetch(`${base}/follow-through`, {
          cache: "no-store",
          signal: request.signal,
        });
        if (!response.ok) return;
        const data = FollowThroughResponseSchema.parse(await response.json());
        if (!request.signal.aborted)
          setSteps({ id: originRoomId, steps: data.plan.steps });
      } catch {
        // 読めなければ札を出さない。
      }
    })();
    return () => request.abort();
  }, [originRoomId]);

  // ほかのルームの結果は使わない。
  const current = room && room.id === originRoomId ? room.data : null;
  const shownSteps =
    steps && steps.id === originRoomId ? steps.steps : NO_STEPS;
  const alternatives = useOutcomeMapAlternatives(originRoomId ?? "", current);
  const outcome = useMemo(
    () => (current ? outcomeOf(current) : null),
    [current],
  );
  const hasMap = outcome !== null;
  const hasSteps = shownSteps.length > 0;
  const rects = useMemo(() => {
    const shown: OutcomeItemKey[] = [
      ...(hasMap ? (["map"] as const) : []),
      ...(hasSteps ? (["nextSteps"] as const) : []),
    ];
    return outcomeItemRects(continuation, positions, shown, obstacles);
  }, [continuation, positions, hasMap, hasSteps, obstacles]);
  const rectList = useMemo(() => [...rects.values()], [rects]);

  if (!originRoomId || rects.size === 0)
    return { layer: null, rects: NO_RECTS };
  return {
    layer: (
      <ContinuationOutcomeLayer
        rects={rects}
        outcome={outcome}
        alternatives={alternatives}
        steps={shownSteps}
        disabled={disabled}
        getZoom={getZoom}
        onMove={onMove}
      />
    ),
    rects: rectList,
  };
}
