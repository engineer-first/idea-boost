"use client";

import { ChevronLeft, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { type BoardBranch, descendantsOf } from "@/contracts/board-branch";
import styles from "./board-branches.module.css";

/** 盤面に描いている付箋の位置と大きさ（ふきだし型は本文で幅が変わる）。 */
export type BranchNote = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

// 枝の線は付箋より下（付箋に隠れてよい）、たたむボタンは付箋より上に置く。
const BRANCH_LINE_Z_INDEX = 0;
const BRANCH_TOGGLE_Z_INDEX = 2_147_482_000;
// たたむボタンは付箋の右端から少し離して置く（board-branches.module.css の .toggle と同じ大きさ）。
const TOGGLE_OFFSET = 6;
const TOGGLE_SIZE = 32;

function anchors(note: BranchNote) {
  return {
    right: { x: note.x + note.width, y: note.y + note.height / 2 },
    left: { x: note.x, y: note.y + note.height / 2 },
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
            data-board-export="skip"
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

// 付箋の右端に出す、子の書きかけを出す＋。選んだ付箋と、指している付箋にだけ見せる。
// 子のある付箋では右の真ん中にたたむボタンがあるので、その下（付箋の右下の外）に置き、
// 押せる範囲どうしを重ねない。キーボードは付箋の Tab で足すので、Tab では止めない。
export function BranchGrowHandle({
  hasChildren,
  visible,
  onGrow,
}: {
  hasChildren: boolean;
  visible: boolean;
  onGrow: () => void;
}) {
  const t = useTranslations("app.freeBoard.branch");
  return (
    <button
      type="button"
      tabIndex={-1}
      data-board-native-control
      data-board-export="skip"
      data-visible={visible}
      data-below-toggle={hasChildren}
      // 指したときだけ見える＋は読み上げに出さない（キーボードは付箋の Tab で足す）。
      aria-hidden={!visible}
      className={styles.grow}
      aria-label={t("grow")}
      title={t("grow")}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={onGrow}
    >
      <Plus aria-hidden="true" />
    </button>
  );
}
