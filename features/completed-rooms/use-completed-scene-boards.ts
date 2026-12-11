"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type CompletedBoardResponse,
  CompletedBoardResponseSchema,
  CompletedRoomDeletedSchema,
  type CompletedScene,
  type CompletedSceneKind,
} from "@/contracts/completed-rooms";

export type SceneBoardState =
  | { status: "loading" }
  | { status: "loaded"; response: CompletedBoardResponse }
  | { status: "error" };
export type SceneBoards = Partial<Record<CompletedSceneKind, SceneBoardState>>;
/** 場面を読んだら成果そのものを見られなくなっていたとき（消された・本人でない・期限切れ）。 */
export type CompletedRoomGone = { deletedAt: number } | { status: 401 | 404 };

/** 読みに行く意味のある場面。記録のない場面（保存の失敗・導入前など）は一覧の状態で分かる。 */
export function isFetchableScene(scene: CompletedScene): boolean {
  return scene.status === "saved" || scene.status === "pending";
}

const NO_BOARDS: SceneBoards = {};

class GoneError extends Error {
  constructor(readonly gone: CompletedRoomGone) {
    super();
  }
}

/**
 * 見返す場面の盤面を読む。いまの場面は待たせずに読み、残りは帯の絵のために 1 つずつ順に読む
 * （先読みは、ほかに読んでいないときだけ 1 つ）。読み終えた場面は読み直さない（再取得を除く）。
 * 成果が見られなくなった（410・401・404）後は読まない。呼ぶ側は onGone でこの部品を外す。
 */
export function useCompletedSceneBoards({
  roomId,
  scenes,
  selected,
  onGone,
}: {
  roomId: string;
  scenes: readonly CompletedScene[];
  selected: CompletedSceneKind;
  onGone: (gone: CompletedRoomGone) => void;
}): { boards: SceneBoards; retry: (kind: CompletedSceneKind) => void } {
  const [loaded, setLoaded] = useState<{ roomId: string; boards: SceneBoards }>(
    { roomId, boards: {} },
  );
  const boards = loaded.roomId === roomId ? loaded.boards : NO_BOARDS;
  const [stopped, setStopped] = useState(false);
  const onGoneRef = useRef(onGone);
  onGoneRef.current = onGone;
  // 読んでいる場面と、その取り消し。部屋が替わったら前の部屋の分は止める。
  const inFlight = useRef<{
    roomId: string;
    requests: Map<CompletedSceneKind, AbortController>;
  }>({ roomId, requests: new Map() });
  // 外すときは読みかけを止め、その「読み込み中」も外す。開発時の StrictMode のように付け直されたら読み直す。
  useEffect(
    () => () => {
      const { requests } = inFlight.current;
      const aborted = [...requests.keys()];
      for (const request of requests.values()) request.abort();
      requests.clear();
      setLoaded((current) => {
        const boards = { ...current.boards };
        for (const kind of aborted)
          if (boards[kind]?.status === "loading") delete boards[kind];
        return { ...current, boards };
      });
    },
    [],
  );
  useEffect(() => {
    if (inFlight.current.roomId !== roomId) {
      for (const request of inFlight.current.requests.values()) request.abort();
      inFlight.current = { roomId, requests: new Map() };
    }
    if (stopped) return;
    const requests = inFlight.current.requests;
    const unread = scenes.filter(
      (scene) =>
        isFetchableScene(scene) &&
        !boards[scene.kind] &&
        !requests.has(scene.kind),
    );
    const current = unread.find((scene) => scene.kind === selected);
    // いまの場面は先読みを待たずに読む。先読みは、ほかに読んでいないときだけ。
    const kinds = [
      ...(current ? [current.kind] : []),
      ...(requests.size === 0 && !current && unread[0] ? [unread[0].kind] : []),
    ];
    for (const kind of kinds) load(kind);
    function load(kind: CompletedSceneKind) {
      const request = new AbortController();
      requests.set(kind, request);
      const set = (state: SceneBoardState) =>
        setLoaded((previous) => ({
          roomId,
          boards: {
            ...(previous.roomId === roomId ? previous.boards : {}),
            [kind]: state,
          },
        }));
      set({ status: "loading" });
      void (async () => {
        let result: SceneBoardState = { status: "error" };
        try {
          const response = await fetch(
            `/api/completed-rooms/${encodeURIComponent(roomId)}/scenes/${kind}`,
            { cache: "no-store", signal: request.signal },
          );
          if (response.status === 410) {
            const deleted = CompletedRoomDeletedSchema.safeParse(
              await response.json().catch(() => null),
            );
            if (deleted.success)
              throw new GoneError({ deletedAt: deleted.data.deletedAt });
          }
          if (response.status === 401 || response.status === 404)
            throw new GoneError({ status: response.status });
          if (!response.ok) throw new Error();
          const data = CompletedBoardResponseSchema.parse(
            await response.json(),
          );
          if (
            data.scene.kind !== kind ||
            (data.board && data.board.kind !== kind)
          )
            throw new Error();
          result = { status: "loaded", response: data };
        } catch (error) {
          if (!request.signal.aborted && error instanceof GoneError) {
            setStopped(true);
            onGoneRef.current(error.gone);
          }
          // 通信や応答の形の失敗は、ブラウザや検証のエラー文を出さず再取得を促す。
        }
        if (request.signal.aborted) return;
        requests.delete(kind);
        set(result);
      })();
    }
  }, [roomId, scenes, selected, stopped, boards]);
  const retry = useCallback(
    (kind: CompletedSceneKind) =>
      setLoaded((current) => {
        if (current.roomId !== roomId) return current;
        const { [kind]: _dropped, ...rest } = current.boards;
        return { roomId, boards: rest };
      }),
    [roomId],
  );
  return { boards, retry };
}
