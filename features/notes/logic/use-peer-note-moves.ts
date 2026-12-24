"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import type { ProtocolNote, ServerMessage } from "@/contracts/room-protocol";

type PreviewMessage = Extract<ServerMessage, { type: "notes:move-preview" }>;
type Preview = PreviewMessage & { expiresAt: number };

/** 動かしている途中の付箋の位置（付箋 id → 位置）。 */
export type MovePreviewPositions = ReadonlyMap<
  string,
  { x: number; y: number }
>;

/**
 * 移動の途中位置（ほかの人の移動と本人のドラッグ）。描くたびに変わるので React の状態に置かず、
 * 付箋を描く盤面だけが購読して確定の付箋へ重ねる（ルームの画面全体を描き直さないため）。
 */
export type MovePreviewStore = {
  get(): MovePreviewPositions;
  subscribe(listener: () => void): () => void;
  /** 本人が動かしている付箋か。それ以外の途中位置は、ほかの人が動かしている。 */
  isOwn?(noteId: string): boolean;
};

export const NO_POSITIONS: MovePreviewPositions = new Map();
const NO_EXCLUDED_NOTES: ReadonlySet<string> = new Set();

/** 確定の付箋へ、ほかの人の移動の途中位置を重ねる。 */
export function applyMovePreviewPositions<
  T extends { id: string; x: number; y: number },
>(notes: T[], positions: MovePreviewPositions): T[] {
  if (positions.size === 0) return notes;
  return notes.map((note) => {
    const position = positions.get(note.id);
    return position ? { ...note, x: position.x, y: position.y } : note;
  });
}

const noSubscription = () => () => {};

/** 動いている付箋の顔ぶれが同じで、ほかの人の位置だけが進んだか。 */
function onlyPeersAdvanced(
  store: MovePreviewStore,
  before: MovePreviewPositions,
  after: MovePreviewPositions,
): boolean {
  if (!store.isOwn || before.size !== after.size) return false;
  for (const [noteId, position] of after) {
    const previous = before.get(noteId);
    if (!previous) return false;
    const moved = previous.x !== position.x || previous.y !== position.y;
    if (moved && store.isOwn(noteId)) return false;
  }
  return true;
}

/**
 * 途中位置の変化を知らせる。数人が同時に動かすと 1 コマに何度も届くので、ほかの人の位置が
 * 進んだだけなら次のコマでまとめて 1 回にする。動き始め・終わりと、本人の動きはすぐ知らせる。
 */
export function subscribePerFrame(
  store: MovePreviewStore,
  listener: () => void,
): () => void {
  let frame: number | null = null;
  let shown = store.get();
  const show = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    shown = store.get();
    listener();
  };
  const unsubscribe = store.subscribe(() => {
    if (onlyPeersAdvanced(store, shown, store.get()))
      frame ??= requestAnimationFrame(show);
    else show();
  });
  return () => {
    unsubscribe();
    if (frame !== null) cancelAnimationFrame(frame);
  };
}

/**
 * 付箋を描く部品で、移動の途中位置を重ねた付箋と、ほかの人が動かしている付箋を読む。途中位置が届いても、
 * この部品から下だけが描き直す。ストアが無いとき（stories・テスト）は notes のまま。
 */
export function useMovePreviewNotes<
  T extends { id: string; x: number; y: number },
>(
  store: MovePreviewStore | undefined,
  notes: T[],
): { notes: T[]; peerMovingIds: ReadonlySet<string> } {
  const subscribe = useMemo(
    () =>
      store
        ? (listener: () => void) => subscribePerFrame(store, listener)
        : noSubscription,
    [store],
  );
  const positions = useSyncExternalStore(
    subscribe,
    () => store?.get() ?? NO_POSITIONS,
    () => store?.get() ?? NO_POSITIONS,
  );
  const shown = useMemo(
    () => applyMovePreviewPositions(notes, positions),
    [notes, positions],
  );
  const peerMovingIds = useMemo(
    () => new Set([...positions.keys()].filter((id) => !store?.isOwn?.(id))),
    [positions, store],
  );
  return { notes: shown, peerMovingIds };
}

export function samePositions(
  a: MovePreviewPositions,
  b: MovePreviewPositions,
) {
  if (a.size !== b.size) return false;
  for (const [id, position] of a) {
    const other = b.get(id);
    if (!other || other.x !== position.x || other.y !== position.y)
      return false;
  }
  return true;
}

// 確定notesを変更せず、現在の版が全件一致する操作の座標だけ重ねる。
// excludedNoteIds は本人の移動が位置を決めている付箋（本人の表示を優先する）。
export function usePeerNoteMoves(
  notes: ProtocolNote[],
  excludedNoteIds: ReadonlySet<string> = NO_EXCLUDED_NOTES,
) {
  const notesRef = useRef(notes);
  const excludedRef = useRef(excludedNoteIds);
  const phaseRevision = useRef(0);
  const previews = useRef(new Map<string, Preview>());
  const sequences = useRef(new Map<string, number>());
  const ended = useRef(new Set<string>());
  const positionsRef = useRef<MovePreviewPositions>(NO_POSITIONS);
  const listeners = useRef(new Set<() => void>());
  const store = useMemo<MovePreviewStore>(
    () => ({
      get: () => positionsRef.current,
      subscribe(listener) {
        listeners.current.add(listener);
        return () => {
          listeners.current.delete(listener);
        };
      },
    }),
    [],
  );
  const valid = useCallback(
    (preview: Preview, current: ProtocolNote[]) =>
      preview.phaseRevision === phaseRevision.current &&
      preview.expiresAt > performance.now() &&
      preview.positions.every((position) =>
        current.some(
          (note) =>
            note.id === position.noteId &&
            note.visibility === "shared" &&
            (note.positionRevision ?? 0) === position.positionRevision &&
            (note.visibilityRevision ?? 0) === position.visibilityRevision,
        ),
      ),
    [],
  );
  // 確定（notes:moved など）で途中位置を外した後、確定の付箋が描き直されるまで知らせない。
  // 先に知らせると、盤面が古い確定位置で一度描かれて付箋が戻って見える。
  const awaitingConfirmedSince = useRef<number | null>(null);
  const publish = useCallback(() => {
    if (awaitingConfirmedSince.current !== null) return;
    const positions = new Map<string, { x: number; y: number }>();
    for (const preview of previews.current.values()) {
      if (!valid(preview, notesRef.current)) continue;
      for (const position of preview.positions)
        if (!excludedRef.current.has(position.noteId))
          positions.set(position.noteId, { x: position.x, y: position.y });
    }
    const next = positions.size === 0 ? NO_POSITIONS : positions;
    if (samePositions(positionsRef.current, next)) return;
    positionsRef.current = next;
    for (const listener of listeners.current) listener();
  }, [valid]);
  const clear = useCallback(() => {
    for (const id of previews.current.keys()) ended.current.add(id);
    previews.current.clear();
    publish();
  }, [publish]);
  useEffect(() => {
    const timer = setInterval(() => {
      let changed = false;
      for (const [id, preview] of previews.current) {
        if (preview.expiresAt <= performance.now()) {
          previews.current.delete(id);
          changed = true;
        }
      }
      // 確定を待ったまま描き直しが来なかったときも、止めたままにしない。
      const awaiting = awaitingConfirmedSince.current;
      if (awaiting !== null && performance.now() - awaiting > 200) {
        awaitingConfirmedSince.current = null;
        changed = true;
      }
      if (changed) publish();
    }, 250);
    return () => clearInterval(timer);
  }, [publish]);
  const applyMessage = useCallback(
    (message: ServerMessage) => {
      if (message.type === "notes:move-preview") {
        if (
          ended.current.has(message.operationId) ||
          (sequences.current.get(message.operationId) ?? 0) >=
            message.sequence ||
          !valid(
            { ...message, expiresAt: performance.now() + message.leaseMs },
            notesRef.current,
          )
        )
          return;
        const ids = new Set(
          message.positions.map((position) => position.noteId),
        );
        // 同じ対象の新操作が来ても、古い終了は新操作へ影響しない。
        for (const [id, preview] of previews.current) {
          if (
            id !== message.operationId &&
            preview.positions.some((position) => ids.has(position.noteId))
          ) {
            previews.current.delete(id);
            ended.current.add(id);
          }
        }
        sequences.current.set(message.operationId, message.sequence);
        previews.current.set(message.operationId, {
          ...message,
          expiresAt: performance.now() + message.leaseMs,
        });
        publish();
      } else if (message.type === "notes:move-ended") {
        ended.current.add(message.operationId);
        previews.current.delete(message.operationId);
        publish();
      } else if (message.type === "notes:moved") {
        for (const [id, preview] of previews.current) {
          if (
            id === message.operationId ||
            preview.positions.some((position) =>
              message.notes.some(
                (note) =>
                  note.id === position.noteId &&
                  ((note.positionRevision ?? 0) !== position.positionRevision ||
                    (note.visibilityRevision ?? 0) !==
                      position.visibilityRevision),
              ),
            )
          ) {
            ended.current.add(id);
            previews.current.delete(id);
          }
        }
        if (message.operationId) ended.current.add(message.operationId);
        awaitingConfirmedSince.current = performance.now();
      } else if (
        message.type === "snapshot" ||
        message.type === "phase:updated"
      ) {
        phaseRevision.current = message.phaseRevision;
        clear();
      } else if (
        message.type === "outcome:published" ||
        message.type === "member:removed" ||
        (message.type === "decision:updated" && message.decision !== null)
      )
        clear();
      else if (message.type === "member_left") {
        for (const [id, preview] of previews.current) {
          if (preview.userId === message.userId) {
            ended.current.add(id);
            previews.current.delete(id);
          }
        }
        publish();
      } else if (
        message.type === "note:deleted" ||
        message.type === "note:updated"
      ) {
        for (const [id, preview] of previews.current) {
          if (
            preview.positions.some((position) =>
              message.type === "note:deleted"
                ? position.noteId === message.noteId
                : position.noteId === message.note.id &&
                  (message.note.visibility !== "shared" ||
                    (message.note.positionRevision ?? 0) !==
                      position.positionRevision ||
                    (message.note.visibilityRevision ?? 0) !==
                      position.visibilityRevision),
            )
          ) {
            ended.current.add(id);
            previews.current.delete(id);
          }
        }
        awaitingConfirmedSince.current = performance.now();
      }
    },
    [clear, publish, valid],
  );
  // 確定の付箋（版）や本人の移動が変わったら、重ねてよい途中位置を選び直す。
  useLayoutEffect(() => {
    notesRef.current = notes;
    excludedRef.current = excludedNoteIds;
    awaitingConfirmedSince.current = null;
    publish();
  }, [notes, excludedNoteIds, publish]);
  // ほかの人がこの付箋のどれかを掴んでいる途中か（期限の切れていない途中位置が届いている）。
  const holds = useCallback(
    (noteIds: readonly string[]) =>
      [...previews.current.values()].some(
        (preview) =>
          preview.expiresAt > performance.now() &&
          preview.positions.some((position) =>
            noteIds.includes(position.noteId),
          ),
      ),
    [],
  );
  return { previews: store, applyMessage, clear, holds };
}
