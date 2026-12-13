"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CompletedBoardResponseSchema,
  type CompletedRoom,
  type CompletedSceneKind,
} from "@/contracts/completed-rooms";
import {
  alternativesFromBoard,
  type OutcomeMapAlternatives,
  type OutcomeMapAlternativesState,
  type OutcomeMapLevel,
} from "./outcome-map";

// まとめマップの段ごとに、ほかに出た案を読む決める場面。
const DECISION_SCENES: readonly [OutcomeMapLevel, CompletedSceneKind][] = [
  ["issue", "problem-decision"],
  ["hmw", "question-decision"],
  ["idea", "idea-decision"],
];

/**
 * まとめマップの「ほかに出た案」（成果の画面と続きのキャンバスで使う）。onLoad で、部屋が通った決める場面の記録を読む（まとめマップが見えたとき、盤面では描いたときに呼ぶ）。
 * 読み終えたら同じ部屋では読み直さない。
 */
export function useOutcomeMapAlternatives(
  roomId: string,
  room: CompletedRoom | null,
): OutcomeMapAlternativesState | undefined {
  const [state, setState] = useState<{
    roomId: string;
    status: OutcomeMapAlternativesState["status"];
    data: OutcomeMapAlternatives | null;
  }>({ roomId, status: "idle", data: null });
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const scenes = room?.scenes;
  const onLoad = useCallback(() => {
    if (!scenes) return;
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setState({ roomId, status: "loading", data: null });
    void (async () => {
      try {
        const entries = await Promise.all(
          DECISION_SCENES.map(async ([level, kind]) => {
            if (!scenes.some((scene) => scene.kind === kind))
              return [level, null] as const;
            const response = await fetch(
              `/api/completed-rooms/${encodeURIComponent(roomId)}/scenes/${kind}`,
              { cache: "no-store", signal: request.signal },
            );
            if (!response.ok) throw new Error();
            const data = CompletedBoardResponseSchema.parse(
              await response.json(),
            );
            return [
              level,
              data.board?.kind === kind
                ? alternativesFromBoard(data.board)
                : null,
            ] as const;
          }),
        );
        if (request.signal.aborted) return;
        setState({
          roomId,
          status: "loaded",
          data: Object.fromEntries(entries) as OutcomeMapAlternatives,
        });
      } catch {
        if (!request.signal.aborted)
          setState({ roomId, status: "failed", data: null });
      }
    })();
  }, [roomId, scenes]);
  if (!room) return undefined;
  // ほかの部屋の結果は見せない。
  const current =
    state.roomId === roomId ? state : { status: "idle" as const, data: null };
  return { status: current.status, data: current.data, onLoad };
}
