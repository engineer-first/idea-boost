"use client";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  type CompletedBoardResponse,
  CompletedBoardResponseSchema,
  type CompletedRoom,
  CompletedRoomDeletedSchema,
  CompletedRoomSchema,
  type CompletedSceneKind,
} from "@/contracts/completed-rooms";
import type { NextStep } from "@/contracts/outcome-follow-through";
import { submitFeedback, useFeedback } from "@/features/feedback";
import {
  OutcomeCanvasEntry,
  OutcomeFollowThrough,
  OutcomeMockup,
  OutcomePrd,
  OutcomeReflection,
} from "@/features/room";
import { CompletedRoomDetailView } from "./completed-room-detail-view";
import { useOutcomeMapAlternatives } from "./use-outcome-map-alternatives";

// 取得の失敗は種類で持ち、表示するときに表示言語の文へ訳す。
type LoadError = "identityError" | "unavailable" | "loadFailedRetry";
function loadErrorOf(status: number): LoadError {
  if (status === 401) return "identityError";
  if (status === 404) return "unavailable";
  return "loadFailedRetry";
}
// 本人確認できない・期限切れや本人でないときは、取り直しても同じ結果になる。
const RETRYABLE_ERRORS: ReadonlySet<LoadError | null> = new Set([
  "loadFailedRetry",
  null,
]);
export function CompletedRoomDetail({
  roomId,
  accountLink,
  aiFeatures = true,
  prdSignIn,
}: {
  roomId: string;
  accountLink?: ReactNode;
  /** ゲストが PRD の段から自分の Claude をつなぐために Google でログインする。戻り先はこの成果の PRD の段。 */
  prdSignIn?: () => Promise<void>;
  // AI_FEATURES=disabled の環境では AI を出さず、「次に試すこと」の案内にする。
  aiFeatures?: boolean;
}) {
  const t = useTranslations("app.completedRoomDetail");
  const feedback = useFeedback(roomId, submitFeedback);
  const [room, setRoom] = useState<CompletedRoom | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError | null>(null);
  const [deletedAt, setDeletedAt] = useState<number | null>(null);
  // 成果の「テキストを保存」「成果をコピー」の文に入れる、決めた次の一歩。
  // どのルームの一覧かを結び付け、ほかのルームの一歩を文に入れない。
  const [loadedSteps, setLoadedSteps] = useState<{
    roomId: string;
    steps: readonly NextStep[];
  } | null>(null);
  const nextSteps =
    loadedSteps?.roomId === roomId ? loadedSteps.steps : undefined;
  const reportSteps = useCallback(
    (steps: readonly NextStep[]) => setLoadedSteps({ roomId, steps }),
    [roomId],
  );
  const [expanded, setExpanded] = useState(false);
  const [chosen, setChosen] = useState<CompletedSceneKind | null>(null);
  // 選んでいなければ、その部屋が通った最初の場面（フリーボードから決めた部屋はアイデアの決定）。
  const selected: CompletedSceneKind =
    chosen !== null && room?.scenes.some((scene) => scene.kind === chosen)
      ? chosen
      : (room?.scenes[0]?.kind ?? "problem-grouping");
  const [scene, setScene] = useState<CompletedBoardResponse | null>(null);
  const [sceneLoading, setSceneLoading] = useState(false);
  const [sceneError, setSceneError] = useState(false);
  const [retry, setRetry] = useState({ roomId });
  const detailController = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    detailController.current?.abort();
    const request = new AbortController();
    detailController.current = request;
    setLoading(true);
    setError(null);
    setDeletedAt(null);
    setRoom(null);
    setScene(null);
    try {
      const response = await fetch(
        `/api/completed-rooms/${encodeURIComponent(roomId)}`,
        { cache: "no-store", signal: request.signal },
      );
      if (response.status === 410) {
        const deleted = CompletedRoomDeletedSchema.safeParse(
          await response.json().catch(() => null),
        );
        if (deleted.success) {
          if (!request.signal.aborted) setDeletedAt(deleted.data.deletedAt);
          return;
        }
      }
      if (!response.ok) {
        if (!request.signal.aborted) setError(loadErrorOf(response.status));
        return;
      }
      const data = CompletedRoomSchema.parse(await response.json());
      if (!request.signal.aborted) setRoom(data);
    } catch {
      // 通信や応答の形の失敗は、ブラウザや検証のエラー文を出さず再取得を促す。
      if (!request.signal.aborted) setError("loadFailedRetry");
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, [roomId]);
  useEffect(() => {
    void load();
    return () => detailController.current?.abort();
  }, [load]);
  useEffect(() => {
    if (!expanded || !room) return;
    if (retry.roomId !== roomId) return;
    const request = new AbortController();
    setScene(null);
    setSceneLoading(true);
    setSceneError(false);
    void (async () => {
      try {
        const response = await fetch(
          `/api/completed-rooms/${encodeURIComponent(roomId)}/scenes/${selected}`,
          { cache: "no-store", signal: request.signal },
        );
        if (request.signal.aborted) return;
        if (response.status === 410) {
          const deleted = CompletedRoomDeletedSchema.safeParse(
            await response.json().catch(() => null),
          );
          if (deleted.success && !request.signal.aborted) {
            setRoom(null);
            setDeletedAt(deleted.data.deletedAt);
            return;
          }
        }
        if (!response.ok) {
          if (response.status === 401 || response.status === 404) {
            setRoom(null);
            setError(loadErrorOf(response.status));
          }
          throw new Error();
        }
        const data = CompletedBoardResponseSchema.parse(await response.json());
        if (
          data.scene.kind !== selected ||
          (data.board && data.board.kind !== selected)
        )
          throw new Error();
        if (!request.signal.aborted) setScene(data);
      } catch {
        if (!request.signal.aborted) setSceneError(true);
      } finally {
        if (!request.signal.aborted) setSceneLoading(false);
      }
    })();
    return () => request.abort();
  }, [roomId, selected, expanded, room, retry]);
  const mapAlternatives = useOutcomeMapAlternatives(roomId, room);
  return (
    <CompletedRoomDetailView
      mapAlternatives={mapAlternatives}
      followThrough={
        room ? (
          <OutcomeFollowThrough
            key={`follow-through-${roomId}`}
            roomId={roomId}
            onStepsChange={reportSteps}
          />
        ) : undefined
      }
      nextSteps={nextSteps}
      prd={
        room ? (
          <OutcomePrd
            key={`prd-${roomId}`}
            roomId={roomId}
            onSignIn={prdSignIn}
          />
        ) : undefined
      }
      mockup={
        room ? (
          <OutcomeMockup
            key={`mockup-${roomId}`}
            roomId={roomId}
            handoff={aiFeatures}
          />
        ) : undefined
      }
      canvas={
        room ? (
          <OutcomeCanvasEntry
            href={`/completed-rooms/${encodeURIComponent(roomId)}/graph`}
          />
        ) : undefined
      }
      reflection={
        room && aiFeatures ? (
          <OutcomeReflection key={`reflection-${roomId}`} roomId={roomId} />
        ) : undefined
      }
      feedback={feedback}
      room={room}
      accountLink={accountLink}
      loading={loading}
      error={error && t(error)}
      deletedAt={deletedAt}
      expanded={expanded}
      selected={selected}
      scene={scene}
      sceneLoading={sceneLoading}
      sceneError={sceneError ? t("sceneLoadFailed") : null}
      onRetry={RETRYABLE_ERRORS.has(error) ? () => void load() : undefined}
      onToggle={() => setExpanded((value) => !value)}
      onSelect={(kind) => {
        setScene(null);
        setSceneLoading(true);
        setChosen(kind);
      }}
      onSceneRetry={() => setRetry({ roomId })}
    />
  );
}
