"use client";

import { useRef, useState } from "react";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import type { NoteStyle } from "@/contracts/note-style";
import { isResultStep, isVotingStep, type RoomPhase } from "@/contracts/phase";
import {
  bubbleNoteSize,
  DECISION_STAMP_TEXT_SPACE,
  DEFAULT_DECIDED_NOTE_PLACEMENT,
  type DecidedNotePlacement,
  type Note,
} from "@/features/notes";
import { IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT } from "./idea-value-feasibility-map";
import { voteBadgePlacementsOnBoard } from "./vote-badge-placement";

// 付箋の票の見せ方。投票中は自分のシール、結果は全員の数を出す。
// 札は、どの付箋でも右下に貼り、どの付箋より前の層に描く（重なった付箋の下に隠さない）。
// 付箋ごとの置き場（layer）を盤面が並べ、付箋はそこへ札を描く。
export function useBoardVoteBadges({
  phase,
  freeVoting,
  votingSkipped,
  drawnNotes,
  onMap,
  noteStyle,
  decidedNoteId,
  decisionPlacement,
  zIndexOf,
}: {
  phase: RoomPhase;
  freeVoting: boolean;
  // 開始待ちで投票を外したフェーズか。その決定では、票の結果（0 票）を出さない。
  votingSkipped: boolean;
  // 描いている付箋。2 軸マップでは、マップの面の左上から測った px の位置に直してある。
  drawnNotes: readonly Note[];
  onMap: boolean;
  noteStyle: NoteStyle;
  decidedNoteId: string | null;
  decisionPlacement: DecidedNotePlacement | undefined;
  zIndexOf: (note: Note) => number;
}) {
  // ref の関数を付箋ごとに保ち、描き直しのたびに置き場を付け直さない。
  const [layers, setLayers] = useState<ReadonlyMap<string, HTMLElement>>(
    () => new Map(),
  );
  const layerRefs = useRef(
    new Map<string, (element: HTMLElement | null) => void>(),
  );
  const layerRefOf = (noteId: string) => {
    const cached = layerRefs.current.get(noteId);
    if (cached) return cached;
    const ref = (element: HTMLElement | null) =>
      setLayers((current) => {
        if (element ? current.get(noteId) === element : !current.has(noteId))
          return current;
        const next = new Map(current);
        if (element) next.set(noteId, element);
        else next.delete(noteId);
        return next;
      });
    layerRefs.current.set(noteId, ref);
    return ref;
  };

  const phaseMode =
    isVotingStep(phase) || freeVoting
      ? "voting"
      : isResultStep(phase) && !votingSkipped
        ? "result"
        : "hidden";
  // フリーボードの投票モードの外では、票の入った付箋にだけ票の数を出す。
  const displayModeOf = (note: Note): "voting" | "result" | "hidden" => {
    if (phase.kind !== "free" || freeVoting) return phaseMode;
    return (note.dotVotes.subjective.count ?? 0) +
      (note.dotVotes.objective.count ?? 0) >
      0
      ? "result"
      : "hidden";
  };

  const placements = voteBadgePlacementsOnBoard(drawnNotes, {
    noteStyle,
    sizeOf: (note) => {
      // 決定した付箋は、はんこを避けて本文を折り返す分だけ高くなることがある（NoteCard と同じ測り方）。
      const extraRightSpace =
        decidedNoteId === note.id ? DECISION_STAMP_TEXT_SPACE : 0;
      if (!onMap && noteStyle === "bubble")
        return bubbleNoteSize(note.content, note.fontSize, {
          bottomSpace: 8,
          extraRightSpace,
        });
      const height = getNoteHeight(note.content, note.fontSize, {
        extraRightSpace,
      });
      return {
        width: NOTE_WIDTH,
        height: onMap
          ? Math.min(IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT, height)
          : height,
      };
    },
    countsOf: (note) => {
      const mode = displayModeOf(note);
      if (mode === "result")
        return {
          subjective: note.dotVotes.subjective.count ?? 0,
          objective: note.dotVotes.objective.count ?? 0,
        };
      if (mode !== "voting") return null;
      const own = (kind: "subjective" | "objective") => {
        const stickers = note.dotVoteStickers.filter(
          (sticker) => sticker.kind === kind,
        ).length;
        return stickers > 0 ? stickers : note.dotVotes[kind].ownCount;
      };
      return { subjective: own("subjective"), objective: own("objective") };
    },
    zIndexOf,
    decisionPlacementOf: (note) =>
      decidedNoteId === note.id
        ? (decisionPlacement ?? DEFAULT_DECIDED_NOTE_PLACEMENT)
        : undefined,
  });

  return {
    displayModeOf,
    placementOf: (noteId: string) => placements.get(noteId)?.placement,
    layerOf: (noteId: string) => layers.get(noteId),
    layerRefOf,
  };
}
