"use client";

import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import { type Note, StickyNote } from "@/features/notes";
import { NOTE_COLOR_STYLES } from "@/features/room-members";
import { TEMPORARY_FRONT_Z_INDEX } from "../logic/board-stacking";
import {
  getIdeaMapNoteBodyFontSize,
  getIdeaMapWorldNotePosition,
  IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT,
} from "../logic/idea-value-feasibility-map";
import type { RoomBoardInteractions } from "../logic/use-room-board-interactions";

// 2 軸マップの付箋の本文。置いた後の付箋と同じ大きさにそろえ、行の途中で切らずに「…」で省く。
// 影は票の欄を持たないので、上下の p-2 だけを除いた高さに収める。
function mapNoteTextStyle(zoom: number, noteHeight: number): CSSProperties {
  const fontSize = getIdeaMapNoteBodyFontSize(zoom);
  const lineHeight = Math.ceil(fontSize * 1.5);
  return {
    fontSize: `${fontSize}px`,
    lineHeight: `${lineHeight}px`,
    display: "-webkit-box",
    WebkitBoxOrient: "vertical",
    WebkitLineClamp: Math.max(1, Math.floor((noteHeight - 16) / lineHeight)),
  };
}

export type SharedNoteGhostProps = {
  ghost: NonNullable<RoomBoardInteractions["dragGhost"]>;
  /** 2 軸マップの上で運んでいるときの、マップの面とカメラの倍率。 */
  map?: { plane: { width: number; height: number }; zoom: number };
};

/** 掴んでいる共有の付箋が板の付箋の一覧に無い間、盤面の上に描く影。 */
export function SharedNoteGhost({ ghost, map }: SharedNoteGhostProps) {
  const t = useTranslations("app.boardCanvas");
  const { note } = ghost;
  const fullHeight = getNoteHeight(note.content, note.fontSize);
  const height = map
    ? Math.min(IDEA_MAP_VIEWPORT_NOTE_HEIGHT_LIMIT, fullHeight)
    : fullHeight;
  const position = map
    ? getIdeaMapWorldNotePosition(
        { value: ghost.y, feasibility: ghost.x },
        fullHeight,
        map.plane,
      )
    : { left: ghost.x, top: ghost.y };
  return (
    <StickyNote
      noteId={note.id}
      testId={map ? "idea-map-drag-ghost" : undefined}
      isLifted
      color={note.color}
      height={height}
      className="pointer-events-none absolute"
      style={{ ...position, zIndex: TEMPORARY_FRONT_Z_INDEX }}
    >
      <p
        className={
          map
            ? "min-h-0 overflow-hidden whitespace-pre-wrap break-words p-2"
            : "min-h-0 flex-1 overflow-hidden p-2"
        }
        style={{
          color: NOTE_COLOR_STYLES[note.color].foregroundColor,
          ...(map
            ? mapNoteTextStyle(map.zoom, height)
            : {
                fontSize: `${note.fontSize}px`,
                lineHeight: `${Math.ceil(note.fontSize * 1.5)}px`,
              }),
        }}
      >
        {note.content || t("notePlaceholder")}
      </p>
    </StickyNote>
  );
}

export type PrivateNoteDragPreviewProps = {
  preview: NonNullable<RoomBoardInteractions["dragPreview"]>;
  /** 保存の応答を待っている本文。編集を確定した直後に運ぶと、下書きだけが新しい。 */
  draftContent?: Note["content"];
};

/** 一覧から運んでいるマイ付箋。欄の外へも出るので、画面に固定して描く。 */
export function PrivateNoteDragPreview({
  preview,
  draftContent,
}: PrivateNoteDragPreviewProps) {
  const t = useTranslations("app.boardCanvas");
  if (typeof document === "undefined") return null;
  const { note, boardZoom, noteDisplayScale } = preview;
  // 置いた後の付箋の元の大きさから、拡大・縮小する倍率。
  const scale = boardZoom ?? noteDisplayScale;
  const height = preview.unscaledNoteHeight ?? preview.height;
  return createPortal(
    <StickyNote
      noteId={note.id}
      testId="private-note-drag-preview"
      isLifted
      color={note.color}
      className="pointer-events-none fixed z-[60] opacity-90"
      style={{
        left: preview.left,
        top: preview.top,
        clipPath: preview.clipPath,
        width: scale === undefined ? preview.width : NOTE_WIDTH,
        height,
        ...(scale === undefined
          ? {}
          : { transform: `scale(${scale})`, transformOrigin: "top left" }),
      }}
    >
      <p
        className={
          boardZoom === undefined
            ? `min-h-0 flex-1 overflow-hidden p-2 text-foreground ${noteDisplayScale === undefined ? "text-sm" : ""}`
            : // 盤面の付箋の本文（NoteCard の textarea）と同じ余白・折り返しにする。
              "min-h-0 flex-1 overflow-hidden whitespace-pre-wrap break-words px-2 pt-2 text-foreground"
        }
        style={
          boardZoom !== undefined
            ? {
                fontSize: `${note.fontSize}px`,
                lineHeight: `${Math.ceil(note.fontSize * 1.5)}px`,
              }
            : noteDisplayScale === undefined
              ? undefined
              : mapNoteTextStyle(noteDisplayScale, height)
        }
      >
        {(draftContent ?? note.content) || t("notePlaceholder")}
      </p>
    </StickyNote>,
    document.body,
  );
}
