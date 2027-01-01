"use client";

import { useTranslations } from "next-intl";
import type { RefObject } from "react";
import { calculateClusters, type PersistentGroup } from "@/contracts/grouping";
import { isGroupingStep, type RoomPhase } from "@/contracts/phase";
import type { Note } from "@/features/notes";
import { type BoardPermissions, canDeleteBoardNote } from "./board-permissions";
import {
  freeBoardGroupActions,
  nextFreeBoardGroupLetter,
} from "./free-board-groups";
import { useGroupShortcuts } from "./use-group-shortcuts";

// 選んだ付箋を消す・グループにする・解く。できるかどうかの条件と、消した後のフォーカスの行き先も持つ。
export function useBoardSelectionEdits({
  phase,
  notes,
  groups,
  selectedNotes,
  selectedNoteId,
  selectionIds,
  permissions,
  blocked,
  isPhoneBoard,
  currentUserId,
  decidedNoteId,
  boardScrollerRef,
  onSelect,
  onNoteDelete,
  beforeDelete,
  onGroupArrange,
  onGroupDelete,
}: {
  phase: RoomPhase;
  notes: readonly Note[];
  groups: PersistentGroup[];
  // 選んだ付箋のうち、共有済みで、自分の画面でたたんで隠していないもの。
  selectedNotes: readonly Note[];
  selectedNoteId: string | null;
  selectionIds: readonly string[];
  permissions: BoardPermissions;
  // つながっていない・盤面の操作を止めている。
  blocked: boolean;
  isPhoneBoard: boolean;
  currentUserId: string | undefined;
  decidedNoteId: string | null;
  boardScrollerRef: RefObject<HTMLElement | null>;
  onSelect: (noteId: string | null) => void;
  onNoteDelete: (noteId: string) => void;
  // 消す付箋の枝の子を、今見えている所に残す。
  beforeDelete: (noteIds: string[]) => void;
  onGroupArrange:
    | ((mode: "group" | "ungroup", noteIds: string[], name?: string) => void)
    | undefined;
  onGroupDelete: ((groupId: string) => void) | undefined;
}) {
  const selectionMessages = useTranslations("app.freeBoard.selection");
  // フリーボードで選んだ付箋が全部自分のものなら、選択バーやキーでまとめて消せる。
  const canDelete =
    phase.kind === "free" &&
    !blocked &&
    permissions.canDeleteNote &&
    selectedNotes.length > 0 &&
    selectedNotes.every(
      (note) =>
        canDeleteBoardNote(phase, note, currentUserId) &&
        decidedNoteId !== note.id,
    );
  // フリーボードで選んだ付箋をグループにする・解く。選択バーと Ctrl / Cmd + G で使う。
  // グループにするときは、選んだ付箋を重心のあたりへ寄せる（位置は RoomDO が決め、元に戻すで戻る）。
  // 解くときは付箋を動かさない。
  // 投票中・決定中など、グループを変えられないとき（permissions.canGroupNote が偽）は出さない。
  const freeBoardGroup = (() => {
    if (
      phase.kind !== "free" ||
      !permissions.canGroupNote ||
      blocked ||
      !onGroupArrange ||
      !onGroupDelete
    )
      return null;
    const ids = selectedNotes.map((note) => note.id);
    const { canGroup, containing } = freeBoardGroupActions(ids, groups);
    const nameOf = (letter: string) =>
      selectionMessages("groupName", { letter });
    return {
      onGroup: canGroup
        ? () =>
            onGroupArrange(
              "group",
              ids,
              nameOf(nextFreeBoardGroupLetter(groups, nameOf)),
            )
        : null,
      onUngroup:
        containing.length > 0
          ? () => {
              for (const group of containing) onGroupDelete(group.id);
            }
          : null,
    };
  })();
  // 本流の整理。グループは近さで決まるので、選んだ付箋を寄せて並べる・離して並べるよう RoomDO に頼む。
  // 操作の帯は出さず（ADR 0058）、Ctrl / Cmd + G・Shift + G だけで使う。付箋を引きずって重ねる・離すのは今のまま。
  const getFlowGroup = (() => {
    // スマホ縦は、付箋を選ぶとグループへ移すシートが開くので使わない。
    if (
      !isGroupingStep(phase) ||
      isPhoneBoard ||
      !permissions.canGroupNote ||
      !permissions.canMoveNote ||
      blocked ||
      !onGroupArrange
    )
      return null;
    const ids = selectedNotes.map((note) => note.id);
    if (ids.length === 0) return null;
    return () => {
      // 画面の枠と同じ近さのまとまり（1 枚だけのものはグループでない）。
      const clusters = calculateClusters(
        notes.filter((note) => note.visibility === "shared" && !note.excluded),
      )
        .filter((cluster) => cluster.length > 1)
        .map((noteIds) => ({ id: noteIds[0] ?? "", name: "", noteIds }));
      const { canGroup, containing } = freeBoardGroupActions(ids, clusters);
      return {
        onGroup: canGroup ? () => onGroupArrange("group", ids) : null,
        onUngroup:
          containing.length > 0 ? () => onGroupArrange("ungroup", ids) : null,
      };
    };
  })();
  useGroupShortcuts({
    scopeRef: boardScrollerRef,
    getActions: freeBoardGroup ? () => freeBoardGroup : getFlowGroup,
  });
  // 消す付箋の上にフォーカスがあると、付箋が外れた後に body へ落ち、盤面の中だけで受けるキーが届かない。
  // 消す前に盤面へ移しておく（文字の入力欄にいるときは動かさない）。
  function keepFocusOnBoard() {
    const scroller = boardScrollerRef.current;
    const active = document.activeElement;
    if (
      !scroller ||
      !(active instanceof HTMLElement) ||
      active === scroller ||
      !scroller.contains(active) ||
      active.closest(
        "input, textarea:not([data-note-key-target]), [contenteditable='true']",
      )
    )
      return;
    scroller.focus({ preventScroll: true });
  }

  // 除外・戻すをマウス・タッチで済ませたら、その付箋の選択を外す（選んでいる間はボタンが出続ける）。
  // ボタンは盤面の外の層にあるので、残ったフォーカスは盤面へ戻し、Ctrl/Cmd+Z が届くようにする。
  function dismissCandidateAction(noteId: string) {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      active.closest("[data-candidate-action], [data-candidate-menu]")
    )
      boardScrollerRef.current?.focus({ preventScroll: true });
    if (selectionIds.includes(noteId)) onSelect(null);
  }

  function deleteSelection() {
    const ids = selectedNotes.map((note) => note.id);
    keepFocusOnBoard();
    onSelect(null);
    beforeDelete(ids);
    for (const id of ids) onNoteDelete(id);
  }

  function deleteNote(noteId: string) {
    keepFocusOnBoard();
    if (selectedNoteId === noteId) {
      onSelect(null);
    }
    beforeDelete([noteId]);
    onNoteDelete(noteId);
  }

  return {
    canDelete,
    deleteSelection,
    deleteNote,
    dismissCandidateAction,
    freeBoardGroup,
  };
}
