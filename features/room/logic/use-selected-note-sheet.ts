"use client";

import { type MouseEvent, type PointerEvent, useRef, useState } from "react";
import { DRAG_THRESHOLD_PX } from "@/contracts/board";
import type { PersistentGroup } from "@/contracts/grouping";
import {
  isGroupingStep,
  isResultStep,
  type RoomPhase,
} from "@/contracts/phase";
import type { SharingState } from "@/contracts/room-protocol";
import { canPublishNoteInTurn } from "@/contracts/sharing";
import type { Note } from "@/features/notes";
import {
  type BoardPermissions,
  canRewriteBoardNote,
} from "./board-permissions";
import { findGroupMovePosition, getGroupMoveTargets } from "./group-move";
import { isIdeaMapViewportStep } from "./idea-value-feasibility-map";
import type { RoomBoardInteractions } from "./use-room-board-interactions";

type GroupMoveResult = { kind: "moved"; name: string } | { kind: "failed" };

// スマホ縦で、付箋をタップで選んだときの操作。下のシートから、直す（C1）・グループへ移す（D1）、
// 2 軸マップではマップのタップで置き先を選ぶ（E1）。
export function useSelectedNoteSheet({
  isPhoneBoard,
  phase,
  notes,
  groups,
  selectedNoteId,
  onSelect,
  permissions,
  modeActive,
  blocked,
  connected,
  outcomePublished,
  freeVoting,
  decidedNoteId,
  currentUserId,
  sharing,
  movePending,
  interactions,
}: {
  isPhoneBoard: boolean;
  phase: RoomPhase;
  // サーバーから届いた共有の付箋（応答待ちの除外・戻すと、マインドマップの並びを重ねる前）。
  notes: Note[];
  groups: PersistentGroup[];
  selectedNoteId: string | null;
  onSelect: (noteId: string | null) => void;
  permissions: BoardPermissions;
  // 投票か、決める付箋を選んでいる間。付箋を押すと票や決定になるので、シートを出さない。
  modeActive: boolean;
  blocked: boolean;
  connected: boolean;
  outcomePublished: boolean;
  freeVoting: boolean;
  decidedNoteId: string | null;
  currentUserId: string;
  sharing: SharingState | null;
  // 移動を元に戻している間は動かせないので、グループの一覧を出さない。
  movePending: boolean;
  interactions: Pick<
    RoomBoardInteractions,
    | "boardRootRef"
    | "ideaMapPlaneRef"
    | "privateNotes"
    | "isNoteDragging"
    | "onNoteMoveTo"
    | "onNotePlaceOnMap"
  >;
}) {
  // 指で引いて動かした付箋。動かした後も選んだままだが、シートは出さず盤面を隠さない。
  // 改めてタップしたら出す。
  const [draggedNoteId, setDraggedNoteId] = useState<string | null>(null);
  if (draggedNoteId !== null && draggedNoteId !== selectedNoteId)
    setDraggedNoteId(null);
  const findSharedNote = (noteId: string) =>
    notes.find(
      (note) =>
        note.id === noteId && note.visibility === "shared" && !note.excluded,
    ) ?? null;
  // 操作が 1 つも無いステップ（投票・決定・結果）では、選んでもシートを出さない。
  const selectedNote =
    isPhoneBoard &&
    !modeActive &&
    selectedNoteId !== null &&
    selectedNoteId !== draggedNoteId
      ? findSharedNote(selectedNoteId)
      : null;

  // 盤面の倍率では小さくて書きにくいので、「直す」はキーボードの上の大きなカードで直す。
  const canEdit =
    selectedNote !== null &&
    !blocked &&
    permissions.canEditNote &&
    canRewriteBoardNote(phase, selectedNote, currentUserId, {
      voting: freeVoting,
      decidedNoteId,
    }) &&
    !outcomePublished;
  const [editNoteId, setEditNoteId] = useState<string | null>(null);
  const editNote =
    canEdit && editNoteId === selectedNote?.id ? selectedNote : null;
  if (editNoteId !== null && editNote === null) setEditNoteId(null);

  // 2 軸マップでは、マップ全体を入れると付箋が小さく、指で狙って運びにくい。
  // 付箋を選んでからマップの置きたい所をタップすると、そこを中心に置く（E1）。
  // マイ付箋（3-2 の自分の番）は出し、共有付箋はドラッグと同じ移動の経路で動かす。
  const canPlaceOnMap =
    isPhoneBoard &&
    isIdeaMapViewportStep(phase) &&
    !isResultStep(phase) &&
    !modeActive &&
    !blocked &&
    !outcomePublished &&
    connected;
  const findPlacementNote = (noteId: string | null) => {
    // 引いて動かした付箋は、置き先の案内（シート）を出していないので、背景のタップで動かさない。
    if (!canPlaceOnMap || noteId === null || noteId === draggedNoteId)
      return null;
    const privateNote = canPublishNoteInTurn(phase, sharing, currentUserId)
      ? interactions.privateNotes.find((note) => note.id === noteId)
      : undefined;
    if (privateNote) return privateNote;
    return permissions.canMoveNote ? findSharedNote(noteId) : null;
  };
  const placementNote = findPlacementNote(selectedNoteId);
  const placementSharedNote =
    placementNote?.visibility === "shared" ? placementNote : null;
  // 置く付箋は、今選んでいる付箋。マップの背景を押すと離したときに選択が外れるので、
  // 押した時点で選んでいた付箋を押下と一緒に覚えておく。選択を外した後は置かない。
  // 指で押した背景はカメラがパンの開始として扱い、クリックを抑える。押した位置から
  // 動かさずに離したタップだけを置き先にする。
  const mapPressRef = useRef<{
    x: number;
    y: number;
    noteId: string | null;
  } | null>(null);
  const isOnMap = (target: EventTarget) =>
    target instanceof Node &&
    interactions.ideaMapPlaneRef.current?.contains(target) === true;
  const onPointerDown = (event: PointerEvent) => {
    // 2 本目の指（ピンチなど）の押下では、1 本目の押下を上書きしない。
    if (event.isPrimary === false) return;
    mapPressRef.current = isOnMap(event.target)
      ? { x: event.clientX, y: event.clientY, noteId: selectedNoteId }
      : null;
  };
  // マップの背景のタップなら、選んだ付箋をそこへ置いて true を返す。ほかの付箋のタップは、その付箋を選ぶ。
  const placeByTap = (
    event: MouseEvent,
    target: HTMLElement | null,
    // suppressed は手のひら・取り消した押下・動かした押下、panned はカメラがパンとして扱った押下。
    { suppressed, panned }: { suppressed: boolean; panned: boolean },
  ): boolean => {
    const press = mapPressRef.current;
    mapPressRef.current = null;
    const note = findPlacementNote(selectedNoteId ?? press?.noteId ?? null);
    if (
      note === null ||
      suppressed ||
      interactions.isNoteDragging ||
      target === null ||
      !isOnMap(target) ||
      target.closest("[data-note-id]")
    )
      return false;
    if (
      panned &&
      (press === null ||
        Math.hypot(event.clientX - press.x, event.clientY - press.y) >=
          DRAG_THRESHOLD_PX)
    )
      return false;
    event.preventDefault();
    event.stopPropagation();
    const placed =
      interactions.onNotePlaceOnMap?.(note.id, event.clientX, event.clientY) ??
      false;
    // 置けなかったとき（元に戻すの応答待ちなど）は、選んだままにしてもう一度置けるようにする。
    onSelect(placed ? null : note.id);
    return true;
  };

  // 整理のステップでは、選んだ付箋をグループの一覧から選んで、そのグループの隣へ動かす（D1）。
  // 動かす処理はドラッグと同じ移動の経路を使う。
  const groupMoveNote =
    isPhoneBoard &&
    isGroupingStep(phase) &&
    permissions.canMoveNote &&
    !blocked &&
    !outcomePublished &&
    !movePending &&
    connected
      ? selectedNote
      : null;
  const groupMoveTargets =
    groupMoveNote !== null
      ? getGroupMoveTargets(groupMoveNote.id, notes, groups)
      : [];
  // 動かした後も選んだままにし、どこへ動かしたか（置けなかったか）をシートで知らせる。
  // 行き先が画面の外でも、動いたことが分かる。
  const [groupMoveResult, setGroupMoveResult] = useState<{
    noteId: string;
    result: GroupMoveResult;
  } | null>(null);
  // 選択を外したり別の付箋を選んだりしたら、前の結果は出さない。
  if (groupMoveResult !== null && groupMoveResult.noteId !== selectedNoteId)
    setGroupMoveResult(null);
  const moveToGroup = (noteId: string, groupId: string) => {
    const target = groupMoveTargets.find((group) => group.id === groupId);
    if (!target) return;
    const position = findGroupMovePosition(noteId, notes, target.memberIds);
    if (!position) {
      setGroupMoveResult({ noteId, result: { kind: "failed" } });
      return;
    }
    if (interactions.onNoteMoveTo?.(noteId, position.x, position.y))
      setGroupMoveResult({
        noteId,
        result: { kind: "moved", name: target.name },
      });
  };

  // シートは、直せるとき（C1）か、マップの置き先を選ぶとき（E1）か、グループへ移せるとき（D1）に出す。
  const sheetNote =
    editNote !== null
      ? null
      : canEdit
        ? selectedNote
        : (placementSharedNote ??
          (groupMoveTargets.length > 0 ? groupMoveNote : null));
  const sheetNoteId = sheetNote?.id ?? null;
  const movesToGroup =
    groupMoveNote !== null && groupMoveNote.id === sheetNoteId;

  return {
    /** シートに出す付箋。シートを出さなければ null。 */
    sheetNote,
    /** シート（SelectedNoteSheet）に渡す操作。 */
    sheetActions: {
      onEdit: canEdit ? () => setEditNoteId(sheetNoteId) : undefined,
      placingOnMap:
        placementSharedNote !== null && placementSharedNote.id === sheetNoteId,
      groupTargets: movesToGroup ? groupMoveTargets : undefined,
      groupMoveResult:
        groupMoveResult?.noteId === sheetNoteId
          ? groupMoveResult?.result
          : undefined,
      onMoveToGroup: movesToGroup
        ? (groupId: string) => moveToGroup(groupMoveNote.id, groupId)
        : undefined,
      onClose: () => onSelect(null),
      // 大きなカードで直した後は開く前の場所が消えているので、選んだ付箋へ戻す。
      returnFocusTo: () =>
        Array.from(
          interactions.boardRootRef.current?.querySelectorAll<HTMLElement>(
            "[data-testid='note-card'][data-note-id]",
          ) ?? [],
        )
          .find((card) => card.dataset.noteId === sheetNoteId)
          ?.querySelector<HTMLElement>("[data-canvas-note-surface]") ?? null,
    },
    /** 大きなカードで直している付箋。 */
    editNote,
    closeEdit: () => setEditNoteId(null),
    /** 付箋を引いて動かし始めた。動かした後にシートで盤面を隠さない。 */
    markDragged: (noteId: string) => {
      if (isPhoneBoard) setDraggedNoteId(noteId);
    },
    /** 付箋をタップで選び直した。 */
    clearDragged: () => setDraggedNoteId(null),
    onPointerDown,
    placeByTap,
  };
}
