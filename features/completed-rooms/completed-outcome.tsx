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
  type CompletedRoom,
  CompletedRoomDeletedSchema,
  CompletedRoomSchema,
} from "@/contracts/completed-rooms";
import {
  FollowThroughResponseSchema,
  type NextStep,
} from "@/contracts/outcome-follow-through";
import { useOutcomeMapAlternatives } from "@/features/room";
import { clearRoomWriting } from "@/lib/room-client/room-writing-storage";
import type { CompletedRoomGone } from "./completed-history";
import { CompletedOutcomeView } from "./completed-outcome-view";
import { OutcomeHistoryDialog } from "./outcome-history-overlay";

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

/**
 * 盤面に入らない・入れない人（別のルームに参加中など）が読む成果。中身は成果の REST で読む（見られる人の確かめはそちら）。
 * 書き換えも AI への依頼もしない。
 */
export function CompletedOutcome({
  roomId,
  openBoard,
}: {
  roomId: string;
  /** 「盤面を開く」（app/ が room-lifecycle の部品を差し込む、ADR 0044）。 */
  openBoard?: ReactNode;
}) {
  const t = useTranslations("app.completedRoomDetail");
  const [room, setRoom] = useState<CompletedRoom | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError | null>(null);
  const [deletedAt, setDeletedAt] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  // 成果の「テキストを保存」「成果をコピー」の文に入れる、決めた次の一歩。
  // どのルームの一覧かを結び付け、ほかのルームの一歩を文に入れない。
  const [loadedSteps, setLoadedSteps] = useState<{
    roomId: string;
    steps: readonly NextStep[];
  } | null>(null);
  const nextSteps =
    loadedSteps?.roomId === roomId ? loadedSteps.steps : undefined;
  const detailController = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    detailController.current?.abort();
    const request = new AbortController();
    detailController.current = request;
    setLoading(true);
    setError(null);
    setDeletedAt(null);
    setRoom(null);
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
      if (request.signal.aborted) return;
      // 盤面を離れている間に完了したルームの書きかけも、ここで消す。
      clearRoomWriting(roomId);
      setRoom(data);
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
  // 次の一歩は読むだけ。読めなければ文に入れない。
  useEffect(() => {
    const request = new AbortController();
    void (async () => {
      try {
        const response = await fetch(
          `/api/completed-rooms/${encodeURIComponent(roomId)}/follow-through`,
          { cache: "no-store", signal: request.signal },
        );
        if (!response.ok) return;
        const data = FollowThroughResponseSchema.parse(await response.json());
        if (!request.signal.aborted)
          setLoadedSteps({ roomId, steps: data.plan.steps });
      } catch {
        // 読めなくても成果は読める。
      }
    })();
    return () => request.abort();
  }, [roomId]);
  const mapAlternatives = useOutcomeMapAlternatives(roomId, room);
  const onUnavailable = useCallback((gone: CompletedRoomGone) => {
    setHistoryOpen(false);
    setRoom(null);
    if ("deletedAt" in gone) setDeletedAt(gone.deletedAt);
    else setError(loadErrorOf(gone.status));
  }, []);
  return (
    <CompletedOutcomeView
      room={room}
      loading={loading}
      error={error && t(error)}
      deletedAt={deletedAt}
      mapAlternatives={mapAlternatives}
      nextSteps={nextSteps}
      openBoard={openBoard}
      onOpenHistory={() => setHistoryOpen(true)}
      history={
        room ? (
          <OutcomeHistoryDialog
            roomId={roomId}
            scenes={room.scenes}
            open={historyOpen}
            onOpenChange={setHistoryOpen}
            onUnavailable={onUnavailable}
          />
        ) : null
      }
      onRetry={RETRYABLE_ERRORS.has(error) ? () => void load() : undefined}
    />
  );
}
