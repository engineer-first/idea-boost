"use client";

import { ChevronLeft, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import type { PointerEvent as ReactPointerEvent } from "react";
import { type BoardBranch, descendantsOf } from "@/contracts/board-branch";
import type { MindMapDropIntent } from "../logic/mind-map-drop";
import {
  MIND_MAP_MOTION_STYLE,
  useTweenedBoxes,
} from "../logic/mind-map-motion";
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
// 掴んだ付箋を離す先の線・輪は、掴んで手前に出した付箋よりも上に描く。盤面は付箋の後にこれを置くので、
// 掴んだ付箋の高さ（room-board-canvas.tsx の TEMPORARY_FRONT_Z_INDEX）と同じ値にする。片方だけ変えない。
const DROP_PREVIEW_Z_INDEX = 2_147_483_647;
// たたむボタンは付箋の右端から少し離して置く（board-branches.module.css の .toggle と同じ大きさ）。
// 子のある付箋の＋（.grow[data-beside-toggle]）は、この右に置くので、変えるときは CSS の left も合わせる。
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
  colorful = false,
  animate = false,
  entering,
  dimmed,
}: {
  notes: readonly BranchNote[];
  branches: readonly BoardBranch[];
  /** この子への線を薄くする（掴んだ付箋を別の付箋へつなぎ直そうとしている間）。 */
  dimmed?: string;
  /** 根から出る枝ごとに色を変え、その先の枝は同じ色を受け継ぐ（マインドマップ）。 */
  colorful?: boolean;
  /** 付箋が並び直したら、線も同じ時間をかけて移る（マインドマップ）。 */
  animate?: boolean;
  /** 新しく出た付箋。その付箋への線を、付箋と一緒にふわっと出す。 */
  entering?: ReadonlySet<string>;
}) {
  const shown = useTweenedBoxes(notes, animate);
  const byId = new Map(shown.map((note) => [note.id, note]));
  const colors = colorful ? branchColors(branches) : null;
  const lines = branches.flatMap((branch) => {
    const parent = byId.get(branch.parentId);
    const child = byId.get(branch.childId);
    return parent && child
      ? [
          {
            id: branch.childId,
            color: colors?.get(branch.childId),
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
          data-branch-child={line.id}
          data-branch-color={line.color}
          data-entering={entering?.has(line.id) || undefined}
          data-dimmed={dimmed === line.id || undefined}
          d={line.d}
          className={styles.line}
          style={{
            ...(line.color === undefined
              ? {}
              : { stroke: `var(--ib-color-branch-${line.color})` }),
            ...(entering?.has(line.id) ? MIND_MAP_MOTION_STYLE : {}),
          }}
        />
      ))}
    </svg>
  );
}

/**
 * マインドマップで掴んだ付箋を今離したら何をするかを、盤面に先に見せる。
 * 並べ替えは入る所に線を、つなぎ直しはつなぐ先の輪と、つなぐ先から掴んだ付箋への下書きの線を出す。
 * 色は選択（操作）の色。下書きの線は破線にして、色だけに頼らない。
 */
export function MindMapDropPreview({
  intent,
  target,
  bubble = false,
}: {
  intent: MindMapDropIntent | null;
  /** つなぎ直す先の付箋（盤面に描いている位置と大きさ）。 */
  target: BranchNote | null;
  /** 付箋が吹き出しなら、輪も丸くする。 */
  bubble?: boolean;
}) {
  if (!intent) return null;
  if (intent.kind === "reorder")
    return (
      <div
        aria-hidden="true"
        data-testid="mind-map-insert-line"
        className={styles.insertLine}
        style={{
          left: intent.line.x,
          top: intent.line.y,
          width: intent.line.width,
          zIndex: DROP_PREVIEW_Z_INDEX,
        }}
      />
    );
  return (
    <>
      {target ? (
        <div
          aria-hidden="true"
          data-testid="mind-map-drop-target"
          data-bubble={bubble || undefined}
          className={styles.dropTarget}
          style={{
            left: target.x,
            top: target.y,
            width: target.width,
            height: target.height,
            zIndex: DROP_PREVIEW_Z_INDEX,
          }}
        />
      ) : null}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 overflow-visible"
        width={1}
        height={1}
        style={{ zIndex: DROP_PREVIEW_Z_INDEX }}
      >
        <path
          data-testid="mind-map-drop-line"
          className={styles.dropLine}
          d={branchPath(
            {
              x: intent.from.x + TOGGLE_OFFSET + TOGGLE_SIZE,
              y: intent.from.y,
            },
            intent.to,
          )}
        />
      </svg>
    </>
  );
}

// 枝の色の数（DESIGN.md の branch-1〜6）。
const BRANCH_COLOR_COUNT = 6;

/**
 * 根（親のない付箋）から出る枝に、上から順に 1〜6 の色を振り、その先の枝は同じ色を受け継ぐ。
 * 誰の画面でも同じ並びから決まるので、同じ色になる。
 */
function branchColors(branches: readonly BoardBranch[]): Map<string, number> {
  const parentOf = new Map(branches.map((b) => [b.childId, b.parentId]));
  // 枝の並びの順（兄弟の上からの順）で振る。掴んで動かしている間は並びが変わらないので、色も変わらない。
  const firstOf = new Map<string, string[]>();
  for (const { parentId, childId } of branches)
    if (!parentOf.has(parentId))
      firstOf.set(parentId, [...(firstOf.get(parentId) ?? []), childId]);
  const colorOfFirst = new Map<string, number>();
  for (const children of firstOf.values())
    for (const [index, id] of children.entries())
      colorOfFirst.set(id, (index % BRANCH_COLOR_COUNT) + 1);
  const colors = new Map<string, number>();
  for (const { childId } of branches) {
    // 根のすぐ下の付箋までさかのぼる。輪になった枝では止める。
    let current = childId;
    const seen = new Set<string>();
    while (!colorOfFirst.has(current) && !seen.has(current)) {
      seen.add(current);
      const parent = parentOf.get(current);
      if (parent === undefined) break;
      current = parent;
    }
    const color = colorOfFirst.get(current);
    if (color !== undefined) colors.set(childId, color);
  }
  return colors;
}

// 子のある付箋の右に出す、枝をたたむ・広げるボタン。たたむのは押した人の画面だけ。
export function BoardBranchToggles({
  notes,
  branches,
  collapsed,
  onToggle,
  animate = false,
}: {
  notes: readonly BranchNote[];
  branches: readonly BoardBranch[];
  collapsed: ReadonlySet<string>;
  onToggle: (noteId: string) => void;
  /** 付箋が並び直したら、ボタンも同じ時間をかけて移る（マインドマップ）。 */
  animate?: boolean;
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
            data-animate={animate}
            aria-label={label}
            aria-expanded={!isCollapsed}
            title={label}
            style={{
              left: right.x + TOGGLE_OFFSET,
              top: right.y,
              zIndex: BRANCH_TOGGLE_Z_INDEX,
              ...(animate ? MIND_MAP_MOTION_STYLE : {}),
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
// 子のある付箋では右の真ん中にたたむボタンがあるので、その右（子との間）に置き、
// 押せる範囲どうしを重ねない。キーボードは付箋の Tab で足すので、Tab では止めない。
export function BranchGrowHandle({
  hasChildren,
  visible,
  onGrow,
  onLinkPointerDown,
}: {
  hasChildren: boolean;
  visible: boolean;
  onGrow: () => void;
  /** ＋を押し始めた。そのまま引くと、離した先の付箋を子としてつなぐ（盤面が受け持つ）。 */
  onLinkPointerDown?: (event: ReactPointerEvent<HTMLButtonElement>) => void;
}) {
  const t = useTranslations("app.freeBoard.branch");
  return (
    <button
      type="button"
      tabIndex={-1}
      data-board-native-control
      data-board-export="skip"
      data-visible={visible}
      data-beside-toggle={hasChildren}
      // 指したときだけ見える＋は読み上げに出さない（キーボードは付箋の Tab で足す）。
      aria-hidden={!visible}
      className={styles.grow}
      aria-label={t("grow")}
      title={t("grow")}
      onPointerDown={(event) => {
        event.stopPropagation();
        onLinkPointerDown?.(event);
      }}
      onClick={onGrow}
    >
      <Plus aria-hidden="true" />
    </button>
  );
}
