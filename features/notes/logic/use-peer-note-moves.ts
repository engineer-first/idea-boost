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
import { createPeerMotion } from "./peer-motion";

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
  /** 次のコマで知らせる予定の本人の動きを、今知らせる（ほかの人の動きと 1 回で描くため）。 */
  flush?(): void;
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

type SmoothPreviews = {
  /** 見せる位置。本人の付箋はそのまま、ほかの人の付箋はなめらかにつないだ位置。 */
  positions: MovePreviewPositions;
  /** ほかの人が動かしている付箋と、離された後に着くまでの付箋。 */
  peerMovingIds: ReadonlySet<string>;
};
const NOT_MOVING: SmoothPreviews = {
  positions: NO_POSITIONS,
  peerMovingIds: new Set(),
};

/**
 * 移動の途中位置を、盤面に見せる位置へ直す。ほかの人の付箋は、届いた位置をカーソルと同じ計算で
 * つなぎ、描き直しをコマに 1 回にまとめる。離された付箋も同じ速さのまま、確定の位置まで運ぶ。
 * 本人の動きと、動き始め・終わりはすぐ知らせる。
 */
export function createSmoothPreviews(
  store: MovePreviewStore,
  // 離された後も運ぶか。自動で並べる部屋では、離すと並びが変わるので運ばない。
  carryReleased: () => boolean = () => true,
) {
  let confirmed: MovePreviewPositions = NO_POSITIONS;
  // ほかの人の付箋の目指す位置と、掴まれたときの確定の位置。
  const targets = new Map<string, { x: number; y: number }>();
  const grabbedFrom = new Map<string, { x: number; y: number } | undefined>();
  const released = new Set<string>();
  let shown = NOT_MOVING;
  let ownShown: MovePreviewPositions = NO_POSITIONS;
  const listeners = new Set<() => void>();

  const forget = (id: string) => {
    targets.delete(id);
    grabbedFrom.delete(id);
    released.delete(id);
  };
  const show = () => {
    const positions = new Map(ownShown);
    for (const id of targets.keys()) {
      const position = motion.position(id);
      if (position) positions.set(id, position);
    }
    const sameIds =
      shown.peerMovingIds.size === targets.size &&
      [...targets.keys()].every((id) => shown.peerMovingIds.has(id));
    if (sameIds && samePositions(shown.positions, positions)) return;
    shown = {
      positions,
      peerMovingIds: sameIds ? shown.peerMovingIds : new Set(targets.keys()),
    };
    for (const listener of listeners) listener();
  };
  const motion = createPeerMotion(() => {
    // 確定の位置を描いた後に手を離す。描く前に離すと、残りをふだんの寄せ方がゆっくり動かす。
    for (const id of released) {
      const [at, to] = [shown.positions.get(id), targets.get(id)];
      if (at?.x === to?.x && at?.y === to?.y) forget(id);
    }
    motion.aim(targets, confirmed);
    store.flush?.();
    show();
  });
  const receive = () => {
    const live = store.get();
    const before = [...targets.keys()].join();
    const own = new Map<string, { x: number; y: number }>();
    for (const [id, position] of live) {
      if (store.isOwn?.(id)) {
        own.set(id, position);
        forget(id);
        continue;
      }
      if (!targets.has(id) || released.has(id))
        grabbedFrom.set(id, confirmed.get(id));
      released.delete(id);
      targets.set(id, position);
    }
    for (const [id, target] of targets) {
      if (live.has(id)) continue;
      const to = confirmed.get(id);
      const from = grabbedFrom.get(id);
      // 確定した移動だけを運ぶ。取り消しや、離した後の別の移動は、盤面のふだんの寄せ方に任せる。
      const settling = released.has(id)
        ? to?.x === target.x && to.y === target.y
        : carryReleased() && to && (to.x !== from?.x || to.y !== from.y);
      const at = shown.positions.get(id);
      const arrived = at?.x === to?.x && at?.y === to?.y;
      if (!to || !settling || arrived) forget(id);
      else {
        released.add(id);
        targets.set(id, to);
      }
    }
    motion.aim(targets, confirmed);
    const ownMoved = !samePositions(ownShown, own);
    ownShown = own;
    if (ownMoved || before !== [...targets.keys()].join()) show();
  };
  return {
    get: () => shown,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** 盤面が描いた確定の付箋を渡す。 */
    confirm(notes: readonly { id: string; x: number; y: number }[]) {
      confirmed = new Map(notes.map(({ id, x, y }) => [id, { x, y }]));
      if (targets.size > 0) receive();
    },
    start() {
      receive();
      const unsubscribe = store.subscribe(receive);
      return () => {
        unsubscribe();
        motion.stop();
      };
    },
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
  carryReleased = true,
): { notes: T[]; peerMovingIds: ReadonlySet<string> } {
  const carryRef = useRef(carryReleased);
  const smooth = useMemo(
    () =>
      store ? createSmoothPreviews(store, () => carryRef.current) : undefined,
    [store],
  );
  useLayoutEffect(() => {
    carryRef.current = carryReleased;
    smooth?.confirm(notes);
  }, [smooth, notes, carryReleased]);
  useLayoutEffect(() => smooth?.start(), [smooth]);
  const get = () => smooth?.get() ?? NOT_MOVING;
  const { positions, peerMovingIds } = useSyncExternalStore(
    smooth?.subscribe ?? noSubscription,
    get,
    get,
  );
  const shown = useMemo(
    () => applyMovePreviewPositions(notes, positions),
    [notes, positions],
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
