"use client";

import type { RefObject } from "react";
import type { PersistentGroup, RenderGroup } from "@/contracts/grouping";
import type { NoteStyle } from "@/contracts/note-style";
import type { RoomPhase } from "@/contracts/phase";
import type { Note } from "@/features/notes";
import type { CanvasBounds, CanvasCamera } from "./canvas-camera";
import { IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT } from "./idea-value-feasibility-map";
import type { LiveCamera } from "./live-camera";
import { boardNoteSize } from "./mind-map-layout";
import type { ScreenArea } from "./screen-area";
import { type NoteSearchTarget, useNoteSearch } from "./use-note-search";

/** 付箋の検索（自分の画面だけ）。開いているかと、盤面を動かす操作を受け取る。 */
export type BoardNoteSearch = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 開いてから、元の場所へ戻る・自分で盤面を動かすまでの間 true。 */
  onActiveChange?: (active: boolean) => void;
  /** 当たりへ動いた。発表者へのフォローを外す。 */
  onJump?: () => void;
  onFit: (bounds: CanvasBounds) => CanvasCamera | null;
  onMove: (camera: CanvasCamera) => boolean;
  /** 言葉で当たらないとき、意味の近い付箋の id を近い順に返す。AI を使わない環境では無い。 */
  onFindNear?: (query: string) => Promise<readonly string[]>;
  /** 発表者の視点を追っている。 */
  followsPresenter?: boolean;
  /** スマホ縦で、盤面の部品に隠れずに見えている範囲。 */
  getPhoneArea?: () => ScreenArea | null;
};

const NO_SEARCH_TARGETS: NoteSearchTarget[] = [];
// グループの名前の札（1 行）の高さ。枠の上に出る。
const GROUP_NAME_HEIGHT = 32;

// 板に出ている付箋の本文と、グループの名前から探す。当たりでない付箋とグループは薄くする。
export function useBoardNoteSearch({
  noteSearch,
  phase,
  notes,
  drawnNotes,
  hiddenNoteIds,
  mapPlane,
  noteStyle,
  groups,
  renderGroups,
  liveCamera,
  boardScrollerRef,
  onReveal,
}: {
  noteSearch: BoardNoteSearch | undefined;
  phase: RoomPhase;
  notes: readonly Note[];
  // 描いている付箋。2 軸マップでは、マップの面の左上から測った px の位置に直してある。
  drawnNotes: readonly Note[];
  // たたんだ枝で隠れている付箋。
  hiddenNoteIds: ReadonlySet<string>;
  // 2 軸マップの面の位置。マップでなければ null。
  mapPlane: { x: number; y: number } | null;
  noteStyle: NoteStyle;
  groups: readonly PersistentGroup[];
  renderGroups: readonly RenderGroup[];
  liveCamera: LiveCamera | undefined;
  boardScrollerRef: RefObject<HTMLDivElement | null>;
  onReveal: (noteId: string) => void;
}) {
  const open = noteSearch?.open === true;
  const origin = mapPlane ?? { x: 0, y: 0 };
  const targets: NoteSearchTarget[] = open
    ? [
        ...(mapPlane ? [] : renderGroups)
          .filter((group) => group.name !== "")
          .map((group) => ({
            id: group.id,
            text: group.name,
            // 名前の札は枠の上に出る。
            bounds: {
              x: group.x,
              y: group.y - GROUP_NAME_HEIGHT,
              width: group.width,
              height: group.height + GROUP_NAME_HEIGHT,
            },
          })),
        ...drawnNotes
          .filter((note) => note.visibility === "shared")
          .map((note) => {
            const size = boardNoteSize(note, mapPlane ? "sticky" : noteStyle);
            return {
              id: note.id,
              text: note.content,
              bounds: {
                x: note.x + origin.x,
                y: note.y + origin.y,
                width: size.width,
                height: mapPlane
                  ? Math.min(IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT, size.height)
                  : size.height,
              },
            };
          }),
        ...notes
          .filter(
            (note) =>
              note.visibility === "shared" && hiddenNoteIds.has(note.id),
          )
          .map((note) => ({ id: note.id, text: note.content, bounds: null })),
      ]
    : NO_SEARCH_TARGETS;
  const search = useNoteSearch({
    open,
    targets,
    boardKey:
      phase.kind === "step" ? `${phase.phase}-${phase.step}` : phase.kind,
    liveCamera,
    onFit: (bounds) => noteSearch?.onFit(bounds) ?? null,
    onMove: (next) => noteSearch?.onMove(next) ?? false,
    onJump: noteSearch?.onJump,
    onReveal,
    onActiveChange: noteSearch?.onActiveChange,
    onFindNear: noteSearch?.onFindNear,
    followsPresenter: noteSearch?.followsPresenter,
  });
  // 当たりがある間だけ、当たりでない付箋とグループを薄くする。
  const hitIds =
    search.hits.length > 0 ? new Set(search.hits.map((hit) => hit.id)) : null;
  const noteIdsOf = (frame: RenderGroup) =>
    groups.find((group) => group.id === frame.persistentGroupId)?.noteIds ?? [];
  // 名前が当たったグループの付箋は、グループごと見せる。
  const litNoteIds =
    hitIds &&
    new Set([
      ...hitIds,
      ...renderGroups
        .filter((frame) => hitIds.has(frame.id))
        .flatMap(noteIdsOf),
    ]);
  // 閉じる・戻るの後も、盤面のキー操作を続けて受ける（押したボタンは消える）。
  const focusBoard = () =>
    boardScrollerRef.current?.focus({ preventScroll: true });

  return {
    open,
    currentId: search.currentId,
    canReturn: search.canReturn,
    returnHome: () => {
      search.returnHome();
      focusBoard();
    },
    /** 付箋の本文で目立たせる言葉。 */
    termsOf: (noteId: string) =>
      hitIds?.has(noteId) ? search.terms : undefined,
    isDimmed: (noteId: string) => litNoteIds?.has(noteId) === false,
    groupStateOf: (frame: RenderGroup): "current" | "dimmed" | undefined =>
      hitIds === null
        ? undefined
        : search.currentId === frame.id
          ? "current"
          : hitIds.has(frame.id) ||
              noteIdsOf(frame).some((id) => hitIds.has(id))
            ? undefined
            : "dimmed",
    /** 検索の欄（NoteSearchBar）に渡す値。 */
    bar: {
      position: search.position,
      count: search.count,
      near: search.near,
      seeking: search.seeking,
      currentText: search.currentText,
      onSearch: search.search,
      onStep: search.step,
      onKeyboardChange: search.refit,
      onClose: () => {
        noteSearch?.onOpenChange(false);
        focusBoard();
      },
    },
  };
}
