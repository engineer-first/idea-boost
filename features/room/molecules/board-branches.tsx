"use client";

import { ChevronLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { getNoteHeight, NOTE_WIDTH } from "@/contracts/board";
import { type BoardBranch, descendantsOf } from "@/contracts/board-branch";
import styles from "./board-branches.module.css";

export type BranchNote = {
  id: string;
  x: number;
  y: number;
  content: string;
  fontSize: number;
};

// 枝の線は付箋より下（付箋に隠れてよい）、たたむボタンは付箋より上に置く。
const BRANCH_LINE_Z_INDEX = 0;
const BRANCH_TOGGLE_Z_INDEX = 2_147_482_000;
// たたむボタンは付箋の右端から少し離して置く（board-branches.module.css の .toggle と同じ大きさ）。
const TOGGLE_OFFSET = 6;
const TOGGLE_SIZE = 32;

function anchors(note: BranchNote) {
  const height = getNoteHeight(note.content, note.fontSize);
  return {
    right: { x: note.x + NOTE_WIDTH, y: note.y + height / 2 },
    left: { x: note.x, y: note.y + height / 2 },
  };
}

/** 親の右の真ん中から子の左の真ん中へ、横にふくらむ曲線を引く。 */
export function branchPath(
  from: { x: number; y: number },
  to: { x: number; y: number },
): string {
  const bend = Math.max(24, Math.abs(to.x - from.x) / 2);
  return `M${from.x} ${from.y}C${from.x + bend} ${from.y} ${to.x - bend} ${to.y} ${to.x} ${to.y}`;
}

// フリーボードの枝の線。盤面（ワールド座標）の層に置き、見えている付箋どうしだけを結ぶ。
export function BoardBranchLines({
  notes,
  branches,
}: {
  notes: readonly BranchNote[];
  branches: readonly BoardBranch[];
}) {
  const byId = new Map(notes.map((note) => [note.id, note]));
  const lines = branches.flatMap((branch) => {
    const parent = byId.get(branch.parentId);
    const child = byId.get(branch.childId);
    return parent && child
      ? [
          {
            id: branch.childId,
            // 線は親の右のたたむボタンの先から出す（ボタンと重ねない）。
            d: branchPath(
              {
                x: anchors(parent).right.x + TOGGLE_OFFSET + TOGGLE_SIZE,
                y: anchors(parent).right.y,
              },
              anchors(child).left,
            ),
          },
        ]
      : [];
  });
  if (lines.length === 0) return null;
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 overflow-visible"
      width={1}
      height={1}
      style={{ zIndex: BRANCH_LINE_Z_INDEX }}
    >
      {lines.map((line) => (
        <path
          key={line.id}
          data-testid="board-branch"
          d={line.d}
          className={styles.line}
        />
      ))}
    </svg>
  );
}

// 子のある付箋の右に出す、枝をたたむ・広げるボタン。たたむのは押した人の画面だけ。
export function BoardBranchToggles({
  notes,
  branches,
  collapsed,
  onToggle,
}: {
  notes: readonly BranchNote[];
  branches: readonly BoardBranch[];
  collapsed: ReadonlySet<string>;
  onToggle: (noteId: string) => void;
}) {
  const t = useTranslations("app.freeBoard.branch");
  const parents = new Set(branches.map((branch) => branch.parentId));
  const toggles = notes.filter((note) => parents.has(note.id));
  if (toggles.length === 0) return null;
  return (
    <>
      {toggles.map((note) => {
        const isCollapsed = collapsed.has(note.id);
        const count = isCollapsed ? descendantsOf(branches, note.id).length : 0;
        const label = isCollapsed ? t("expand", { count }) : t("collapse");
        const { right } = anchors(note);
        return (
          <button
            key={note.id}
            type="button"
            data-board-native-control
            className={styles.toggle}
            data-collapsed={isCollapsed}
            aria-label={label}
            aria-expanded={!isCollapsed}
            title={label}
            style={{
              left: right.x + TOGGLE_OFFSET,
              top: right.y,
              zIndex: BRANCH_TOGGLE_Z_INDEX,
            }}
            onClick={() => onToggle(note.id)}
          >
            {isCollapsed ? (
              <span aria-hidden="true">{count}</span>
            ) : (
              <ChevronLeft aria-hidden="true" />
            )}
          </button>
        );
      })}
    </>
  );
}
