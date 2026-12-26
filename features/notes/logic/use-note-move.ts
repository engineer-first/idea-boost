"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CANVAS_COORDINATE_LIMIT,
  DRAG_BROADCAST_THROTTLE_MS,
} from "@/contracts/board";
import { isIdeaMappingStep, isPhaseStep } from "@/contracts/phase";
import type {
  ClientMessage,
  MoveCancelReason,
  MoveReceipt,
  ProtocolNote,
  ServerMessage,
} from "@/contracts/room-protocol";
import { createThrottled } from "@/lib/throttle";

import {
  type MovePreviewPositions,
  type MovePreviewStore,
  NO_POSITIONS,
  samePositions,
  usePeerNoteMoves,
} from "./use-peer-note-moves";

type Operation = {
  id: string;
  anchorId: string;
  before: ProtocolNote[];
  delta: { x: number; y: number };
  phaseRevision: number;
  // 離したときのフェーズ（ロビーは0）。進んだ先が別のフェーズなら送り直さない（#1442）。
  phase: number;
  mapRevision: number;
  space: "canvas" | "map";
  status: "preview" | "pending";
  // 共有の応答待ちの付箋を動かした操作。対象の版が決まる共有の確定まで RoomDO へ送らない。
  waitingShare?: true;
  // 古い版で断られ、送り直しを待っている。サーバーはこのidを知らない。
  blocked?: boolean;
  retries?: number;
  // 再接続の前に確定を送った先頭。切断で RoomDO が取り消していた・届いていなかったら、新しいidで送り直す。
  reconnected?: true;
  // ステップが進む直前に離した移動。離したときの工程の版を添えて送る（#1442）。
  releasedPhaseRevision?: number;
  // 進む前に送った先頭。進んだ後に届いて RoomDO が保存しなかったら（取消・期限切れ・不明・拒否）、
  // 進んだ後の工程の版（この値）と離したときの版を添えて送り直す（#1442）。
  stepAdvanced?: number;
};
// ステップが進む直前に離した移動を、進んだ通知まで預かる時間。RoomDO の受付時間（5秒）より短くする。
const RELEASED_CARRY_MS = 3_000;
type Capability = {
  enabled: boolean;
  phaseRevision: number;
  phase: number;
  groupRevision: number;
  mapRevision: number;
  space: "canvas" | "map";
};
// 未確定の移動が決めている付箋の位置。
function movePositions(operations: Operation[]): MovePreviewPositions {
  if (operations.length === 0) return NO_POSITIONS;
  const positions = new Map<string, { x: number; y: number }>();
  for (const operation of operations)
    for (const note of operation.before)
      positions.set(note.id, {
        x: note.x + operation.delta.x,
        y: note.y + operation.delta.y,
      });
  return positions;
}

// 表示だけに未確定の移動を重ねる。確定notes・分類・履歴は変更しない。
function renderMoves(
  notes: ProtocolNote[],
  operations: Operation[],
): ProtocolNote[] {
  const positions = movePositions(operations);
  if (positions.size === 0) return notes;
  return notes.map((note) => {
    const position = positions.get(note.id);
    return position ? { ...note, ...position } : note;
  });
}

// 本人の先行操作で更新された版だけを後続へ引き継ぐ。掴んだ座標は保つ。
function advanceVersions(
  operations: Operation[],
  before: MoveReceipt["before"],
  after: MoveReceipt["after"],
): Operation[] {
  return operations.map((operation) => ({
    ...operation,
    before: operation.before.map((note) => {
      const previous = before.find((target) => target.noteId === note.id);
      const saved = after.find((target) => target.noteId === note.id);
      return previous &&
        saved &&
        (note.positionRevision ?? 0) === previous.positionRevision &&
        (note.visibilityRevision ?? 0) === previous.visibilityRevision
        ? {
            ...note,
            positionRevision: saved.positionRevision,
            visibilityRevision: saved.visibilityRevision,
          }
        : note;
    }),
  }));
}

// 相手の確定で版が進んでも、移動を最新の版へ載せ替えて送り直す（何度も断られたら諦める）。
const MOVE_RETRY_LIMIT = 2;
// 付箋の最新の姿。undefined は知らせが無い（手元の姿のまま）、null は消えた。
type LatestOf = (id: string) => ProtocolNote | null | undefined;
// 届いている付箋の一覧から最新の姿を引く。一覧に無い付箋は消えた。
function latestIn(notes: readonly ProtocolNote[]): LatestOf {
  return (id) => notes.find((note) => note.id === id) ?? null;
}
// 送り直しても動かせなかったときの知らせ。
export const MOVE_CONFLICT_MESSAGE =
  "ほかの人の操作と重なり、付箋を動かせませんでした";
// 最新の版で使えるか。消えた・非公開になった・共有し直された付箋は使えない。
function usable(note: ProtocolNote, latest: ProtocolNote | null): boolean {
  return (
    latest !== null &&
    latest.visibility === "shared" &&
    (latest.visibilityRevision ?? 0) === (note.visibilityRevision ?? 0)
  );
}
// 最新の版へ載せ替えた移動。載せ替えられなければ null。
// 掴んだ付箋は離した位置を保ち、選んで一緒に動かした付箋は同じだけ動かす。相手が動かした付箋は
// 相手の位置から同じだけ動き、相手の移動も本人の移動も捨てない。掴んだ付箋以外が消された・
// 非公開になったら、残りだけを動かす。掴んだ付箋が使えなければ載せ替えない。
function rebase(operation: Operation, latestOf: LatestOf): Operation | null {
  if (operation.waitingShare) return null;
  const anchor =
    operation.before.find((note) => note.id === operation.anchorId) ??
    operation.before[0];
  const before: ProtocolNote[] = [];
  for (const note of operation.before) {
    const latest = latestOf(note.id);
    if (latest === undefined) before.push(note);
    else if (usable(note, latest) && latest) before.push(latest);
    else if (note.id === anchor.id) return null;
  }
  const moved = before.find((note) => note.id === anchor.id) ?? anchor;
  return {
    ...operation,
    before,
    delta: {
      x: anchor.x + operation.delta.x - moved.x,
      y: anchor.y + operation.delta.y - moved.y,
    },
  };
}
// 最新の版と食い違う付箋を含むか。
function stale(operation: Operation, latestOf: LatestOf): boolean {
  return operation.before.some((note) => {
    const latest = latestOf(note.id);
    return (
      latest !== undefined &&
      (!usable(note, latest) ||
        (latest?.positionRevision ?? 0) !== (note.positionRevision ?? 0))
    );
  });
}

export type MoveFeedback = { operationId: string; message: string };
/** 共有が確定した付箋の、RoomDO 上の位置と版。 */
export type SharedPosition = {
  x: number;
  y: number;
  positionRevision: number;
  visibilityRevision: number;
};
// snapshot で取り消すとき、列の移動が前提にした工程・マップと比べて理由の種類を選ぶ。
function snapshotCancelReason(
  queue: readonly Operation[],
  cap: {
    phaseRevision: number;
    mapRevision: number;
    space: Operation["space"];
  },
  message: Extract<ServerMessage, { type: "snapshot" }>,
): MoveCancelReason {
  if (queue.some((operation) => operation.phaseRevision !== cap.phaseRevision))
    return "phase-changed";
  if (
    queue.some(
      (operation) =>
        operation.mapRevision !== cap.mapRevision ||
        operation.space !== cap.space,
    )
  )
    return "map-changed";
  return message.decision !== null ? "decided" : "resynced";
}

export function useNoteMove({
  notes,
  getNotes,
  send,
  createId,
  updateNotes,
}: {
  notes: ProtocolNote[];
  getNotes: () => ProtocolNote[];
  send: (message: ClientMessage) => void;
  createId: () => string;
  updateNotes: (update: (notes: ProtocolNote[]) => ProtocolNote[]) => void;
}) {
  const capability = useRef<Capability>({
    enabled: false,
    phaseRevision: 0,
    phase: 0,
    groupRevision: 0,
    mapRevision: 0,
    space: "canvas",
  });
  const operationsRef = useRef<Operation[]>([]);
  const [operations, setOperations] = useState<Operation[]>([]);
  // 位置を移動の表示が決めている付箋。共有の応答待ちの表示や、ほかの人の移動の途中位置が
  // 位置を上書きしないために使う。
  const movedNoteIds = useMemo(
    () =>
      new Set(
        operations.flatMap((operation) =>
          operation.before.map((note) => note.id),
        ),
      ),
    [operations],
  );
  const peerMoves = usePeerNoteMoves(notes, movedNoteIds);
  const [feedback, setFeedback] = useState<MoveFeedback | null>(null);
  const [receipt, setReceipt] = useState<MoveReceipt | null>(null);
  const frameRef = useRef<number | null>(null);
  const previewSender = useMemo(
    () =>
      createThrottled(
        (value: Operation) =>
          send({
            type: "note:move:preview",
            operationId: value.id,
            delta: value.delta,
          }),
        DRAG_BROADCAST_THROTTLE_MS,
      ),
    [send],
  );
  // ドラッグ中の位置は描くたびに変わる。React の状態は掴む・離す・確定などで変え、
  // 途中の位置は盤面が購読する入れ物へ知らせる（ルームの画面全体を描き直さないため）。
  const ownPositions = useRef<MovePreviewPositions>(NO_POSITIONS);
  const ownListeners = useRef(new Set<() => void>());
  const lastSetOperations = useRef<Operation[]>(operations);
  // 状態を変えてから描かれるまでは途中の位置を知らせない。先に知らせると、確定で外した
  // 付箋が古い確定位置で一度描かれて戻って見える。描かれた後に知らせる。
  const committing = useRef(false);
  const publishOwn = useCallback(() => {
    const next = movePositions(operationsRef.current);
    if (samePositions(ownPositions.current, next)) return;
    ownPositions.current = next;
    for (const listener of ownListeners.current) listener();
  }, []);
  const publish = useCallback(
    (next: Operation[], immediate = false) => {
      operationsRef.current = next;
      if (immediate) {
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
        if (lastSetOperations.current === next) return;
        lastSetOperations.current = next;
        committing.current = true;
        setOperations(next);
      } else if (frameRef.current === null)
        frameRef.current = requestAnimationFrame(() => {
          frameRef.current = null;
          if (!committing.current) publishOwn();
        });
    },
    [publishOwn],
  );
  useLayoutEffect(() => {
    lastSetOperations.current = operations;
    committing.current = false;
    publishOwn();
  }, [operations, publishOwn]);
  const previews = useMemo<MovePreviewStore>(() => {
    let peer: MovePreviewPositions = NO_POSITIONS;
    let own: MovePreviewPositions = NO_POSITIONS;
    let merged: MovePreviewPositions = NO_POSITIONS;
    return {
      isOwn: (noteId) => ownPositions.current.has(noteId),
      flush() {
        if (frameRef.current === null || committing.current) return;
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
        publishOwn();
      },
      get() {
        const nextPeer = peerMoves.previews.get();
        const nextOwn = ownPositions.current;
        if (nextPeer !== peer || nextOwn !== own) {
          peer = nextPeer;
          own = nextOwn;
          merged =
            own.size === 0
              ? peer
              : peer.size === 0
                ? own
                : new Map([...peer, ...own]);
        }
        return merged;
      },
      subscribe(listener) {
        const unsubscribe = peerMoves.previews.subscribe(listener);
        ownListeners.current.add(listener);
        return () => {
          unsubscribe();
          ownListeners.current.delete(listener);
        };
      },
    };
  }, [peerMoves.previews, publishOwn]);
  const sendStart = useCallback(
    (operation: Operation) => {
      send({
        type: "note:move:start",
        operationId: operation.id,
        expectedPhaseRevision: operation.phaseRevision,
        expectedGroupRevision: capability.current.groupRevision,
        expectedMapRevision: operation.mapRevision,
        coordinateSpace: operation.space,
        targets: operation.before.map((note) => ({
          noteId: note.id,
          positionRevision: note.positionRevision ?? 0,
          visibilityRevision: note.visibilityRevision ?? 0,
        })),
        ...(operation.releasedPhaseRevision === undefined
          ? {}
          : { releasedPhaseRevision: operation.releasedPhaseRevision }),
      });
    },
    [send],
  );
  // 列の先頭になった操作を RoomDO へ送り始める。
  const launch = useCallback(
    (operation: Operation) => {
      if (operation.waitingShare) return;
      sendStart(operation);
      if (operation.status === "pending")
        send({
          type: "note:move:commit",
          operationId: operation.id,
          delta: operation.delta,
        });
      else previewSender(operation);
    },
    [previewSender, send, sendStart],
  );
  // 先頭を新しいidで送り直す。古いidの遅れた結果は先頭と一致しないので無視される。
  const restart = useCallback(
    (queue: Operation[], cancelPrevious: boolean) => {
      const [head, ...rest] = queue;
      if (!head) return;
      // blockedのidはサーバーへ送っていないので、そのまま使う。
      const next: Operation = {
        ...head,
        id: head.blocked ? head.id : createId(),
        blocked: false,
      };
      previewSender.cancel();
      publish([next, ...rest], true);
      if (cancelPrevious)
        send({ type: "note:move:cancel", operationId: head.id });
      launch(next);
    },
    [createId, launch, previewSender, publish, send],
  );
  const retryRef = useRef(() => {});
  retryRef.current = () => {
    const [head, ...rest] = operationsRef.current;
    if (!head?.blocked) return;
    // ほかの人が掴んでいる間は送り直さない（断られて回数を使い切らない）。離せば確定か終わりが届く。
    if (peerMoves.holds(head.before.map((note) => note.id))) return;
    const rebased = rebase(head, latestIn(getNotes()));
    if (rebased) {
      restart([rebased, ...rest], false);
      return;
    }
    publish([], true);
    setFeedback({ operationId: head.id, message: MOVE_CONFLICT_MESSAGE });
  };
  // ステップが進む（工程の版・タイマーの通知）ときに外した、離し終えた未送信の移動。
  // 進んだ通知（phase:updated）が離したときの工程の次の版なら、列へ戻して送る（#1442）。
  const carriedRef = useRef<{ at: number; operations: Operation[] } | null>(
    null,
  );
  // 同じく、進む通知で表示を戻す前の、保存待ちの先頭。
  const carriedHeadRef = useRef<{ at: number; operation: Operation } | null>(
    null,
  );
  // 通知を受けて取り消すときは reason を添え、RoomDO が本番で数える（#1401）。
  const cancel = useCallback(
    (noteId?: string, reason?: MoveCancelReason) => {
      const queue = operationsRef.current;
      const head = queue[0];
      if (
        !head ||
        (noteId && !queue.some((operation) => operation.anchorId === noteId))
      )
        return;
      const last = queue.at(-1);
      previewSender.cancel();
      // 対象付きの取消は今掴んでいる1操作だけ。Escape等は未送信分をすべて破棄する。
      if (
        noteId &&
        last?.status === "preview" &&
        last.anchorId === noteId &&
        queue.length > 1
      ) {
        publish(queue.slice(0, -1), true);
        return;
      }
      if (head.waitingShare || head.blocked) {
        // RoomDO へ何も送っていないので、本人の表示から外すだけでよい。
        publish([], true);
        return;
      }
      if (head.status === "pending") {
        const released = queue
          .slice(1)
          .filter(
            (operation) =>
              operation.status === "pending" && !operation.waitingShare,
          );
        if (
          released.length > 0 &&
          (reason === "phase-changed" || reason === "timer-stopped")
        )
          carriedRef.current = { at: Date.now(), operations: released };
        publish([head], true);
        send({ type: "note:move:status", operationId: head.id });
      } else {
        send(
          reason
            ? { type: "note:move:cancel", operationId: head.id, reason }
            : { type: "note:move:cancel", operationId: head.id },
        );
        publish([], true);
      }
    },
    [send, previewSender, publish],
  );
  // 盤面が掴みを取り消したとき。その付箋を掴んでいる途中でなければ（切断などで先に外れた）何もしない。
  const cancelDrag = useCallback(
    (noteId?: string) => {
      const last = operationsRef.current.at(-1);
      if (noteId && (last?.status !== "preview" || last.anchorId !== noteId))
        return;
      cancel(noteId);
    },
    [cancel],
  );
  // 接続が切れたら、掴んでいる途中の移動だけを外す。離し終えた移動は再接続の後に送る。
  // 切断したか。次の snapshot だけを再接続として扱う（接続中の snapshot は従来どおり取り消す）。
  const suspendedRef = useRef(false);
  const suspend = useCallback(() => {
    suspendedRef.current = true;
    const queue = operationsRef.current;
    const last = queue.at(-1);
    if (last?.status !== "preview") return;
    previewSender.cancel();
    if (queue.length === 1 && !last.waitingShare && !last.blocked)
      send({ type: "note:move:cancel", operationId: last.id });
    publish(queue.slice(0, -1), true);
  }, [previewSender, publish, send]);
  // 再接続の snapshot の後、送信できるようになったら、切れる前に確定を送った先頭の結果を照会する。
  const resume = useCallback(() => {
    const head = operationsRef.current[0];
    if (head?.reconnected && head.status === "pending")
      send({ type: "note:move:status", operationId: head.id });
  }, [send]);
  useEffect(() => {
    const timer = setInterval(() => {
      const current = operationsRef.current[0];
      if (!current || current.waitingShare) return;
      if (current.blocked) retryRef.current();
      else if (current.status === "pending")
        send({ type: "note:move:status", operationId: current.id });
      else
        send({
          type: "note:move:preview",
          operationId: current.id,
          delta: current.delta,
        });
    }, 2_000);
    return () => {
      clearInterval(timer);
      previewSender.cancel();
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      const current = operationsRef.current[0];
      if (
        current?.status === "preview" &&
        !current.waitingShare &&
        !current.blocked
      )
        send({ type: "note:move:cancel", operationId: current.id });
    };
  }, [send, previewSender]);
  const start = useCallback(
    (
      noteId: string,
      selectedIds: readonly string[] = [noteId],
      // 共有の応答待ちの付箋を掴んだとき、本人の画面に出ている共有後の姿を渡す。
      pendingShare?: ProtocolNote,
    ) => {
      if (operationsRef.current.at(-1)?.status === "preview") return;
      if (!capability.current.enabled) {
        setFeedback({
          operationId: "unsupported",
          message: "サーバー更新前のため複数移動は利用できません。",
        });
        return;
      }
      const ids =
        !pendingShare && selectedIds.includes(noteId)
          ? [...new Set(selectedIds)]
          : [noteId];
      // 確定通知と次の入力が同じ描画にまとまっても、受信済みの版を使う。
      const displayed = renderMoves(
        pendingShare
          ? getNotes().map((note) =>
              note.id === pendingShare.id ? pendingShare : note,
            )
          : getNotes(),
        operationsRef.current,
      );
      const before = ids.flatMap((id) => {
        const note = displayed.find((note) => note.id === id);
        return note ? [note] : [];
      });
      if (
        before.length !== ids.length ||
        before.some((note) => note.visibility !== "shared")
      )
        return;
      const cap = capability.current;
      const next: Operation = {
        id: createId(),
        anchorId: noteId,
        before,
        delta: { x: 0, y: 0 },
        phaseRevision: cap.phaseRevision,
        phase: cap.phase,
        mapRevision: cap.mapRevision,
        space: cap.space,
        status: "preview",
        ...(pendingShare ? { waitingShare: true as const } : {}),
      };
      const queue = operationsRef.current;
      publish([...queue, next], true);
      setFeedback(null);
      if (queue.length === 0 && !next.waitingShare) sendStart(next);
    },
    [createId, getNotes, publish, sendStart],
  );
  const move = useCallback(
    (noteId: string, x: number, y: number) => {
      const queue = operationsRef.current;
      const current = queue.at(-1);
      if (
        !current ||
        current.anchorId !== noteId ||
        current.status !== "preview"
      )
        return;
      const anchor = current.before.find((note) => note.id === noteId);
      if (!anchor) return;
      const min = current.space === "map" ? 0 : -CANVAS_COORDINATE_LIMIT;
      const max = current.space === "map" ? 100 : CANVAS_COORDINATE_LIMIT;
      const delta = {
        x: Math.max(
          min - Math.min(...current.before.map((n) => n.x)),
          Math.min(
            max - Math.max(...current.before.map((n) => n.x)),
            x - anchor.x,
          ),
        ),
        y: Math.max(
          min - Math.min(...current.before.map((n) => n.y)),
          Math.min(
            max - Math.max(...current.before.map((n) => n.y)),
            y - anchor.y,
          ),
        ),
      };
      const next = { ...current, delta };
      publish([...queue.slice(0, -1), next]);
      if (queue.length === 1 && !next.waitingShare && !next.blocked)
        previewSender(next);
    },
    [previewSender, publish],
  );
  const end = useCallback(
    (noteId: string, x: number, y: number) => {
      move(noteId, x, y);
      const queue = operationsRef.current;
      const current = queue.at(-1);
      if (
        !current ||
        current.anchorId !== noteId ||
        current.status !== "preview"
      )
        return;
      previewSender.cancel();
      const next: Operation = {
        ...current,
        status: "pending",
      };
      publish([...queue.slice(0, -1), next], true);
      if (queue.length === 1 && !next.waitingShare && !next.blocked)
        send({
          type: "note:move:commit",
          operationId: current.id,
          delta: current.delta,
        });
    },
    [move, previewSender, publish, send],
  );
  // 共有の結果が出たら、待たせていた移動を確定した版へ付け替えて送る。
  // 本人が離した位置を保つ。共有できなかったときは送らずに捨てる。
  const resolveShare = useCallback(
    (noteId: string, shared: SharedPosition | null) => {
      const queue = operationsRef.current;
      const waits = (operation: Operation) =>
        operation.waitingShare === true && operation.anchorId === noteId;
      if (!queue.some(waits)) return;
      const headWaited = waits(queue[0]);
      let first = true;
      const next = queue.flatMap((operation): Operation[] => {
        if (!waits(operation)) return [operation];
        if (!shared) return [];
        const { waitingShare: _, ...ready } = operation;
        const rebased = first;
        first = false;
        return [
          {
            ...ready,
            before: operation.before.map((note) => ({
              ...note,
              ...(rebased ? { x: shared.x, y: shared.y } : {}),
              visibility: "shared" as const,
              positionRevision: shared.positionRevision,
              visibilityRevision: shared.visibilityRevision,
            })),
            delta: rebased
              ? {
                  x: operation.before[0].x + operation.delta.x - shared.x,
                  y: operation.before[0].y + operation.delta.y - shared.y,
                }
              : operation.delta,
          },
        ];
      });
      if (!shared) previewSender.cancel();
      publish(next, true);
      if (headWaited && next[0]) launch(next[0]);
    },
    [launch, previewSender, publish],
  );
  const applyMessage = useCallback(
    (message: ServerMessage) => {
      peerMoves.applyMessage(message);
      // 工程の通知は進む通知（snapshot・timer:updated）の直後に続けて届く。間に移動の結果が
      // 届いたら、一時停止などで外した移動なので持ち越さない（#1442）。
      if (message.type === "note:move:result") {
        carriedRef.current = null;
        carriedHeadRef.current = null;
      }
      const mapChanged =
        (message.type === "idea-map:state" ||
          message.type === "phase:updated") &&
        message.mapRevision !== undefined &&
        message.mapRevision !== capability.current.mapRevision;
      let resumed: Operation | undefined;
      let reconnecting = false;
      if (mapChanged) {
        const id = operationsRef.current.at(-1)?.id;
        cancel(
          undefined,
          message.type === "phase:updated" ? "phase-changed" : "map-changed",
        );
        if (id)
          setFeedback({
            operationId: id,
            message: "盤面の広さが変更されました。もう一度操作してください。",
          });
      }
      if (message.type === "snapshot") {
        capability.current = {
          enabled: message.moveProtocolVersion === 1,
          phaseRevision: message.phaseRevision,
          phase: message.phase.kind === "step" ? message.phase.phase : 0,
          groupRevision: message.groupRevision ?? 0,
          mapRevision: message.mapRevision ?? 0,
          space:
            isPhaseStep(message.phase, 3, 2) ||
            isIdeaMappingStep(message.phase) ||
            isPhaseStep(message.phase, 3, 5)
              ? "map"
              : "canvas",
        };
        const cap = capability.current;
        const queue = operationsRef.current;
        const wasSuspended = suspendedRef.current;
        suspendedRef.current = false;
        if (
          !wasSuspended ||
          queue.some(
            (operation) =>
              operation.phaseRevision !== cap.phaseRevision ||
              operation.mapRevision !== cap.mapRevision ||
              operation.space !== cap.space,
          )
        )
          // 工程を変える・決めるとき、RoomDO は phase:updated などより先に snapshot を送り直す。
          cancel(undefined, snapshotCancelReason(queue, cap, message));
        else if (queue.length > 0) {
          // 再接続。離し終えた移動は残し、掴んでいた途中の移動だけを外す。
          const kept = queue.filter(
            (operation) => operation.status !== "preview",
          );
          if (kept.length !== queue.length) previewSender.cancel();
          const [head, ...rest] = kept;
          resumed =
            head?.status === "pending" && !head.blocked && !head.waitingShare
              ? { ...head, reconnected: true }
              : undefined;
          reconnecting = true;
          publish(resumed ? [resumed, ...rest] : kept, true);
        }
      }
      if (message.type === "notes:moved")
        capability.current.groupRevision = message.groupRevision;
      if (
        (message.type === "group:updated" ||
          message.type === "group:deleted" ||
          message.type === "group:revision" ||
          message.type === "phase:updated") &&
        message.groupRevision !== undefined
      )
        capability.current.groupRevision = message.groupRevision;
      if (
        (message.type === "idea-map:state" ||
          message.type === "phase:updated") &&
        message.mapRevision !== undefined
      )
        capability.current.mapRevision = message.mapRevision;
      if (message.type === "phase:updated") {
        capability.current.phaseRevision = message.phaseRevision;
        capability.current.phase =
          message.phase.kind === "step" ? message.phase.phase : 0;
        capability.current.space =
          isPhaseStep(message.phase, 3, 2) ||
          isIdeaMappingStep(message.phase) ||
          isPhaseStep(message.phase, 3, 5)
            ? "map"
            : "canvas";
      }
      if (
        message.type === "phase:updated" ||
        message.type === "outcome:published" ||
        // 時間切れの後も RoomDO は共有付箋の移動を受け付ける。掴んでいる付箋を戻さない。
        (message.type === "timer:updated" &&
          message.timer.status !== "running" &&
          message.timer.status !== "ended") ||
        (message.type === "decision:updated" && message.decision !== null)
      ) {
        cancel(
          undefined,
          message.type === "phase:updated"
            ? "phase-changed"
            : message.type === "timer:updated"
              ? "timer-stopped"
              : "decided",
        );
        const head = operationsRef.current[0];
        if (
          head?.status === "pending" &&
          !head.waitingShare &&
          (message.type === "phase:updated" ||
            message.type === "timer:updated") &&
          carriedHeadRef.current?.operation.id !== head.id
        )
          carriedHeadRef.current = { at: Date.now(), operation: head };
        if (head) publish([{ ...head, delta: { x: 0, y: 0 } }], true);
      }
      if (message.type === "phase:updated") {
        const carried = carriedRef.current;
        const carriedHead = carriedHeadRef.current;
        carriedRef.current = null;
        carriedHeadRef.current = null;
        const cap = capability.current;
        const fresh = (at: number) => Date.now() - at <= RELEASED_CARRY_MS;
        const releasable = (operation: Operation) =>
          operation.phaseRevision + 1 === message.phaseRevision &&
          operation.phase === cap.phase &&
          operation.mapRevision === cap.mapRevision &&
          operation.space === cap.space;
        const [head, ...rest] = operationsRef.current;
        if (
          head &&
          carriedHead &&
          head.id === carriedHead.operation.id &&
          fresh(carriedHead.at) &&
          releasable(carriedHead.operation)
        )
          publish(
            [
              { ...carriedHead.operation, stepAdvanced: message.phaseRevision },
              ...rest,
            ],
            true,
          );
        const resent =
          carried && fresh(carried.at)
            ? carried.operations.filter(releasable).map(
                ({ blocked: _, ...operation }): Operation => ({
                  ...operation,
                  phaseRevision: message.phaseRevision,
                  releasedPhaseRevision: operation.phaseRevision,
                }),
              )
            : [];
        if (resent.length > 0) {
          const queue = operationsRef.current;
          publish([...queue, ...resent], true);
          if (queue.length === 0) launch(resent[0]);
        }
      }
      const head = operationsRef.current[0];
      const ownBatch =
        message.type === "notes:moved" && head?.id === message.operationId;
      if (ownBatch && head) {
        publish([
          head,
          ...advanceVersions(
            operationsRef.current.slice(1),
            head.before.map((note) => ({
              noteId: note.id,
              x: note.x,
              y: note.y,
              positionRevision: note.positionRevision ?? 0,
              visibilityRevision: note.visibilityRevision ?? 0,
            })),
            message.notes.map((note) => ({
              noteId: note.id,
              x: note.x,
              y: note.y,
              positionRevision: note.positionRevision ?? 0,
              visibilityRevision: note.visibilityRevision ?? 0,
            })),
          ),
        ]);
      }
      // 再接続の先頭が動かす付箋は、先頭の結果で版を進める。後ろで同じ付箋を動かす移動もその行き先を起点にする。
      const chained = new Set(resumed?.before.map((note) => note.id));
      const changedNotes =
        message.type === "note:updated"
          ? [message.note]
          : message.type === "notes:moved" && !ownBatch
            ? message.notes
            : message.type === "snapshot" && reconnecting
              ? message.notes.filter((note) => !chained.has(note.id))
              : [];
      const gone = (id: string) =>
        (message.type === "note:deleted" && message.noteId === id) ||
        (message.type === "snapshot" &&
          reconnecting &&
          !chained.has(id) &&
          !message.notes.some((note) => note.id === id));
      const conflicting = (operation: Operation, index: number) =>
        !(
          index === 0 &&
          operation.status === "pending" &&
          !operation.blocked
        ) &&
        // 共有の応答待ちの付箋はまだ非共有で届く（本文の保存の通知など）。競合と数えない。
        !operation.waitingShare &&
        operation.before.some(
          (note) =>
            gone(note.id) ||
            changedNotes.some(
              (changed) =>
                changed.id === note.id &&
                (changed.visibility !== "shared" ||
                  (changed.positionRevision ?? 0) !==
                    (note.positionRevision ?? 0) ||
                  (changed.visibilityRevision ?? 0) !==
                    (note.visibilityRevision ?? 0)),
            ),
        );
      const queue = operationsRef.current;
      const [first] = queue;
      if (first && queue.some(conflicting)) {
        // 成立しなくなった移動だけを外す。1枚の移動は最新の版へ載せ替え、
        // 関係のない移動（離し終えた未送信分・掴んでいる移動）は残す。
        // 後ろの移動は、前に並んだ移動の行き先を起点にしている。外した・載せ替えた移動の後ろで
        // 同じ付箋を動かす移動も、その付箋が直前にある位置と版（null は消えた）へ付け直す。
        const bases = new Map<string, ProtocolNote | null>();
        const latestNote = (id: string): ProtocolNote | null | undefined =>
          gone(id) ? null : changedNotes.find((note) => note.id === id);
        let dropped: Operation | undefined;
        const next = queue.flatMap((operation, index): Operation[] => {
          const tainted = operation.before.some((note) => bases.has(note.id));
          if (!conflicting(operation, index) && !tainted) return [operation];
          const rebased = rebase(operation, (id) =>
            bases.has(id) ? bases.get(id) : latestNote(id),
          );
          if (rebased) {
            for (const note of operation.before) {
              const base = rebased.before.find((item) => item.id === note.id);
              bases.set(
                note.id,
                base
                  ? {
                      ...base,
                      x: base.x + rebased.delta.x,
                      y: base.y + rebased.delta.y,
                    }
                  : null,
              );
            }
            return [rebased];
          }
          dropped ??= operation;
          for (const target of operation.before)
            if (!bases.has(target.id)) {
              const latest = latestNote(target.id);
              bases.set(target.id, latest === undefined ? target : latest);
            }
          return [];
        });
        if (!conflicting(first, 0)) publish(next, true);
        else if (next[0]?.id === first.id) restart(next, !first.blocked);
        else {
          // 先頭は掴んでいる途中か、送り直し待ち。送り直し待ちのidはサーバーが知らない。
          previewSender.cancel();
          if (!first.blocked)
            send({
              type: "note:move:cancel",
              operationId: first.id,
              reason: "note-changed",
            });
          publish(next, true);
          if (next[0]) launch(next[0]);
        }
        if (dropped)
          setFeedback({
            operationId: dropped.id,
            message: MOVE_CONFLICT_MESSAGE,
          });
      }
      const current = operationsRef.current[0];
      if (
        current &&
        message.type === "error" &&
        message.operationId === current.id
      ) {
        if (current.status === "pending") {
          // エラーへの即時再照会はerror→statusの応答ループになる。
          // commitは再送せず、2秒timerまたは再接続snapshotで照会する。
          return;
        }
        previewSender.cancel();
        publish([], true);
        setFeedback({ operationId: current.id, message: message.message });
        return;
      }
      if (
        message.type !== "note:move:result" ||
        !current ||
        message.operationId !== current.id
      )
        return;
      // 確定送信後は照会だけ。遅延start ACKやactive結果をcommit再送の根拠にしない。
      if (message.status === "active") return;

      previewSender.cancel();
      // 切断で RoomDO が取り消した（cancelled）・確定が届かなかった（unknown）・
      // 古い接続の操作が期限切れになった（expired）。どれも確定は適用されていない。
      if (
        (message.status === "cancelled" ||
          message.status === "unknown" ||
          message.status === "expired") &&
        current.reconnected
      ) {
        const { reconnected: _, ...head } = current;
        restart([head, ...operationsRef.current.slice(1)], false);
        return;
      }
      if (message.status !== "accepted" && current.stepAdvanced !== undefined) {
        const { stepAdvanced, ...head } = current;
        restart(
          [
            {
              ...head,
              phaseRevision: stepAdvanced,
              releasedPhaseRevision: head.phaseRevision,
            },
            ...operationsRef.current.slice(1),
          ],
          false,
        );
        return;
      }
      if (
        message.status !== "accepted" &&
        current.releasedPhaseRevision !== undefined
      ) {
        // 送り直した移動が断られたら、進んだ先で動かせない。前と同じく知らせずに外す。
        const rest = operationsRef.current.slice(1);
        publish(rest, true);
        if (rest[0]) launch(rest[0]);
        return;
      }
      const latestOf = latestIn(getNotes());
      const retries = (current.retries ?? 0) + 1;
      const rebased =
        message.status === "rejected" && retries <= MOVE_RETRY_LIMIT
          ? rebase(current, latestOf)
          : null;
      if (rebased) {
        const rest = operationsRef.current
          .slice(1)
          .map(
            (operation) =>
              (stale(operation, latestOf) && rebase(operation, latestOf)) ||
              operation,
          );
        if (stale(current, latestOf))
          restart([{ ...rebased, retries }, ...rest], false);
        // 相手が掴んでいる間は、相手の確定か2秒後の照会で送り直す。
        // 断られたidへ先に送ったpreview・commitのunknownと取り違えないよう、新しいidで待つ。
        else
          publish(
            [{ ...current, id: createId(), blocked: true, retries }, ...rest],
            true,
          );
        return;
      }
      if (message.status === "accepted" && message.receipt) {
        const saved = message.receipt;
        capability.current.groupRevision = Math.max(
          capability.current.groupRevision,
          saved.groupRevisionAfter,
        );
        if (capability.current.phaseRevision === saved.phaseRevision)
          updateNotes((notes) =>
            notes.map((note) => {
              const position = saved.after.find(
                (target) => target.noteId === note.id,
              );
              return position &&
                (note.positionRevision ?? 0) <= position.positionRevision &&
                (note.visibilityRevision ?? 0) === position.visibilityRevision
                ? {
                    ...note,
                    x: position.x,
                    y: position.y,
                    positionRevision: position.positionRevision,
                  }
                : note;
            }),
          );
        if (saved.changed) setReceipt(saved);
      } else if (message.status === "accepted") {
        // 成功は保持するが不可視receiptの代わりに前の操作の逆操作情報を公開しない。
        setReceipt(null);
      } else if (message.status !== "cancelled")
        setFeedback({
          operationId: current.id,
          message:
            message.reason ??
            "移動を確認できませんでした。もう一度操作してください。",
        });
      // 工程が進んでいたら、進む直前に離した移動（#1442）だけを続けて送る。
      const saved = message.status === "accepted" ? message.receipt : undefined;
      const waiting = saved
        ? advanceVersions(
            operationsRef.current
              .slice(1)
              .filter(
                (operation) =>
                  capability.current.phaseRevision === saved.phaseRevision ||
                  operation.releasedPhaseRevision === saved.phaseRevision,
              ),
            saved.before,
            saved.after,
          )
        : [];
      publish(waiting, true);
      if (waiting[0]) launch(waiting[0]);
    },
    [
      cancel,
      createId,
      getNotes,
      launch,
      publish,
      restart,
      send,
      updateNotes,
      previewSender,
      peerMoves.applyMessage,
    ],
  );
  // ほかの人の移動の途中位置と、本人のドラッグ中の最新の位置は、盤面が movePreviews を購読して重ねる。
  const renderedNotes = useMemo(
    () => renderMoves(notes, operations),
    [notes, operations],
  );
  const enabled = useCallback(() => capability.current.enabled, []);
  const owns = useCallback(
    (id?: string) =>
      operationsRef.current.some(
        (operation) => !id || operation.anchorId === id,
      ),
    [],
  );
  const last = operations.at(-1);
  return {
    notes: renderedNotes,
    movedNoteIds,
    resolveShare,
    draggingNoteId: last?.status === "preview" ? last.anchorId : null,
    frontNoteId: last?.anchorId ?? null,
    pending: operations.some((operation) => operation.status === "pending"),
    feedback,
    receipt,
    enabled,
    owns,
    suspend,
    resume,
    applyMessage,
    clearPeerMoves: peerMoves.clear,
    movePreviews: previews,
    start,
    move,
    end,
    cancel,
    cancelDrag,
  };
}
