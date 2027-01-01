"use client";

import type { NoteStyle } from "@/contracts/note-style";
import type { NoteColor } from "@/contracts/room-protocol";
import { TEMPORARY_FRONT_Z_INDEX } from "../logic/board-stacking";
import type { DropBox } from "../logic/mind-map-drop";
import { MIND_MAP_MOTION_STYLE } from "../logic/mind-map-motion";
import type { BoardBranches } from "../logic/use-board-branches";
import type { BranchLinkDrag } from "../logic/use-branch-link-drag";
import {
  BoardBranchLines,
  BoardBranchToggles,
  MindMapDropPreview,
} from "../molecules/board-branches";
import {
  BranchDraftNote,
  BranchPendingNote,
} from "../molecules/branch-draft-note";
import styles from "./room-board-canvas.module.css";

type LayerProps = {
  board: BoardBranches;
  // 板に見えている共有の付箋の、位置と大きさ。
  notes: readonly DropBox[];
  // 並べ替えの動きを付けるか。誰かが付箋を掴んでいる間は付けない。
  animate: boolean;
};

// 付箋の後ろに描く枝の線。
export function BoardBranchesBehindNotes({
  board,
  notes,
  animate,
}: LayerProps) {
  return (
    <BoardBranchLines
      notes={[
        ...notes,
        ...board.pendingNotes,
        ...(board.draftBox ? [board.draftBox] : []),
      ]}
      branches={board.shownBranches}
      colorful={board.autoLayout}
      left={board.autoLayout ? board.left : undefined}
      animate={animate}
      entering={board.enteringNoteIds}
      dimmed={
        board.dropIntent?.kind === "connect"
          ? board.dropIntent.childId
          : undefined
      }
    />
  );
}

// 付箋の前に描く、たたむボタン・離した先の線と輪・書きかけの付箋。
export function BoardBranchesInFront({
  board,
  notes,
  animate,
  linkDrag,
  noteStyle,
  color,
}: LayerProps & {
  linkDrag: BranchLinkDrag;
  noteStyle: NoteStyle;
  color: NoteColor;
}) {
  const { autoLayout, dropIntent, draft, draftBox } = board;
  const motionClassName = animate ? styles.mapNote : "";
  const motionStyle = autoLayout ? MIND_MAP_MOTION_STYLE : {};
  return (
    <>
      <BoardBranchToggles
        notes={notes}
        branches={board.branches}
        collapsed={board.collapsed}
        onToggle={board.toggleCollapse}
        animate={animate}
        colorful={autoLayout}
        left={autoLayout ? board.leftBranches : undefined}
      />
      <MindMapDropPreview
        bubble={noteStyle === "bubble"}
        intent={linkDrag.intent ?? dropIntent}
        target={
          linkDrag.intent
            ? linkDrag.target
            : dropIntent?.kind === "connect"
              ? (notes.find((note) => note.id === dropIntent.parentId) ?? null)
              : null
        }
      />
      {board.pendingNotes.map((note) => (
        // 確定して送り、まだ届いていない付箋。届くまで書きかけのあった場所に出しておく。
        <div
          key={note.id}
          data-testid="branch-pending-note"
          className={`pointer-events-none absolute ${motionClassName}`}
          style={{ left: note.x, top: note.y, ...motionStyle }}
        >
          <BranchPendingNote
            color={color}
            shape={noteStyle}
            content={note.content}
            width={note.width}
            height={note.height}
          />
        </div>
      ))}
      {draft && draftBox ? (
        <div
          className={`pointer-events-auto absolute ${motionClassName}`}
          style={{
            left: draftBox.x,
            top: draftBox.y,
            ...motionStyle,
            zIndex: TEMPORARY_FRONT_Z_INDEX,
          }}
        >
          <BranchDraftNote
            key={draft.id}
            color={color}
            shape={noteStyle}
            onConfirm={board.drafts.confirm}
            onCancel={board.drafts.cancel}
          />
        </div>
      ) : null}
    </>
  );
}
